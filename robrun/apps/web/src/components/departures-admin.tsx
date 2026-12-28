'use client';

import { DiscordLinkStatus, type DiscordLinkState } from './ui/discord-link-status';
import { Field } from './ui/setting';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { useFeedback } from './feedback';
import { Countdown, formatParis } from './event-shared';
import { Empty, ErrorBox, Loading } from './ui/states';

interface Departure {
  eventId: string;
  startsAt: string;
  serverName: string | null;
  region: 'EU' | 'NA';
  regionLabel: string;
  message: string;
  mentionRoleId: string | null;
  status: 'SCHEDULED' | 'CANCELLED' | 'DONE';
  phase: string;
  organizerName: string;
  version: number;
  counts: { present: number; absent: number; maybe: number };
  publication: {
    state: 'NOT_PUBLISHED' | 'PENDING' | 'PUBLISHED' | 'ERROR';
    label: string;
    channelId: string | null;
    messageId: string | null;
    lastErrorLabel: string | null;
  };
}
interface AnnouncePreview {
  channelId: string;
  willMention: boolean;
  alreadyPublished: boolean;
}
interface Payload {
  guildId: string;
  next: Departure | null;
  history: Departure[];
  settings: { channelId: string | null; reminderOffsets: number[] };
  offsets: { value: number; label: string }[];
  available: boolean;
  discord: DiscordLinkState;
  channels: { id: string; name: string; botCanPost: boolean }[];
}
interface Form {
  date: string;
  time: string;
  serverName: string;
  region: 'EU' | 'NA';
  message: string;
  mentionRoleId: string;
}
const STATUS: Record<Departure['status'], string> = { SCHEDULED: 'Planifié', CANCELLED: 'Annulé', DONE: 'Terminé' };

/** Heure de Paris d'un instant, au format des champs date et heure. */
function parisParts(iso: string): { date: string; time: string } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('fr-CA', {
      timeZone: 'Europe/Paris',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  ) as Record<string, string>;
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
const fetchDepartures = (csrf: string) => api<Payload>('/api/departures', csrf);
const blank: Form = { date: '', time: '20:30', serverName: '', region: 'EU', message: '', mentionRoleId: '' };

export function DeparturesAdmin({ csrfToken, roles }: { csrfToken: string; roles: { id: string; name: string }[] }) {
  const fb = useFeedback();
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [serverNow, setServerNow] = useState(() => new Date().toISOString());
  const [form, setForm] = useState<Form>(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [offsets, setOffsets] = useState<number[]>([]);
  const [channelId, setChannelId] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [preview, setPreview] = useState<AnnouncePreview | null>(null);
  const [announceChannel, setAnnounceChannel] = useState('');

  const apply = useCallback((r: Awaited<ReturnType<typeof fetchDepartures>>) => {
    if (!r.ok) return setError(r.message);
    setError(null);
    setData(r.data);
    setServerNow(new Date().toISOString());
    setOffsets(r.data.settings.reminderOffsets);
    setChannelId(r.data.settings.channelId ?? '');
    if (r.data.next) {
      const p = parisParts(r.data.next.startsAt);
      setForm({
        date: p.date,
        time: p.time,
        serverName: r.data.next.serverName ?? '',
        region: r.data.next.region,
        message: r.data.next.message,
        mentionRoleId: r.data.next.mentionRoleId ?? '',
      });
    } else setForm(blank);
  }, []);
  const load = async () => apply(await fetchDepartures(csrfToken));
  useEffect(() => {
    void fetchDepartures(csrfToken).then(apply);
  }, [csrfToken, apply]);

  const pending = data?.next?.publication.state === 'PENDING';
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => void fetchDepartures(csrfToken).then(apply), 4000);
    return () => clearInterval(t);
  }, [pending, csrfToken, apply]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const next = data?.next ?? null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    const common = {
      startsAtLocal: `${form.date}T${form.time}`,
      serverName: form.serverName.trim() === '' ? null : form.serverName.trim(),
      region: form.region,
      message: form.message,
    };
    const r = next
      ? await api(`/api/departures/${next.eventId}`, csrfToken, { method: 'PATCH', json: { expectedVersion: next.version, ...common } })
      : await api('/api/departures', csrfToken, { method: 'POST', json: { ...common, mentionRoleId: form.mentionRoleId || null } });
    setBusy(false);
    if (r.ok) {
      fb.success(
        next
          ? 'Départ modifié. Le message Discord est mis à jour automatiquement ; les participants sont prévenus si la date a changé.'
          : 'Départ planifié. Aucun Wipe n’est lancé et les finances ne changent pas.',
      );
      await load();
      return;
    }
    const champs = (r.body as { champs?: { field: string; message: string }[] } | null)?.champs;
    if (champs) setErrors(Object.fromEntries(champs.map((c) => [c.field, c.message])));
    fb.error(r.message);
    if (r.status === 409) await load();
  }

  async function cancel() {
    if (!next) return;
    setBusy(true);
    const r = await api(`/api/departures/${next.eventId}/cancel`, csrfToken, { method: 'POST', json: { expectedVersion: next.version } });
    setBusy(false);
    setConfirmCancel(false);
    if (r.ok) fb.success('Départ annulé. Les participants sont prévenus sur Discord.');
    else fb.error(r.message);
    await load();
  }

  async function previewAnnounce() {
    if (!next) return;
    setBusy(true);
    const r = await api<{ preview: AnnouncePreview }>(`/api/departures/${next.eventId}/announce`, csrfToken, {
      method: 'POST',
      json: { expectedVersion: next.version, confirm: false, ...(announceChannel ? { channelId: announceChannel } : {}) },
    });
    setBusy(false);
    if (r.ok) {
      setPreview(r.data.preview);
      setAnnounceChannel(r.data.preview.channelId);
    } else fb.error(r.message);
  }

  async function publish() {
    if (!next || !preview) return;
    setBusy(true);
    const r = await api(`/api/departures/${next.eventId}/announce`, csrfToken, {
      method: 'POST',
      json: { expectedVersion: next.version, confirm: true, channelId: announceChannel || preview.channelId },
    });
    setBusy(false);
    setPreview(null);
    if (r.ok) fb.success('Publication demandée : le bot envoie le message dans quelques secondes.');
    else fb.error(r.message);
    await load();
  }

  async function saveSettings() {
    setBusy(true);
    const r = await api('/api/departures/settings', csrfToken, {
      method: 'PUT',
      json: { channelId: channelId || null, reminderOffsets: offsets },
    });
    setBusy(false);
    if (r.ok) fb.success('Réglages enregistrés.');
    else fb.error(r.message);
    await load();
  }

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!data) return <Loading />;
  const err = (k: string) => errors[k] && <p className="mt-1 text-xs text-signal">{errors[k]}</p>;

  return (
    <div className="space-y-8">
      <p className="card border-ok/40 p-4 text-sm" role="note">
        Cette page <strong>planifie</strong> le prochain départ du clan. Elle ne lance aucun Wipe, ne remet aucune finance à zéro et ne
        change ni les sessions ni les rôles : le Wipe financier reste une action distincte, manuelle et réservée aux administrateurs
        principaux.{' '}
        <Link href="/commandement?vue=wipe" className="underline">
          Ouvrir la préparation du Wipe (équipe, checklists, missions)
        </Link>
      </p>

      {next && (
        <section className="card p-6" aria-labelledby="dp-next">
          <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-center">
            <div>
              <p className="eyebrow">Départ planifié</p>
              <h2 id="dp-next" className="mt-1 text-2xl font-display font-medium">
                {formatParis(next.startsAt)}
              </h2>
              <p className="mt-1 text-sm text-dim">
                Serveur : {next.serverName ?? 'À déterminer'} · {next.regionLabel} · organisé par {next.organizerName}
              </p>
              <p className="mt-2 text-sm tabular-nums text-dim">
                {next.counts.present} présent{next.counts.present > 1 ? 's' : ''} · {next.counts.maybe} incertain
                {next.counts.maybe > 1 ? 's' : ''} · {next.counts.absent} absent{next.counts.absent > 1 ? 's' : ''}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-panel-2 px-6 py-5 text-center md:min-w-56">
              <p className="label">Départ dans</p>
              <Countdown startsAt={next.startsAt} serverNow={serverNow} large />
            </div>
          </div>
          <div className="mt-6 border-t border-line pt-5" aria-labelledby="dp-pub">
            <h3 id="dp-pub" className="text-base font-display font-medium">
              Annonce sur Discord
            </h3>
            <p className="mt-1 text-sm" role="status">
              Statut : <strong>{next.publication.label}</strong>
              {next.publication.state === 'ERROR' && next.publication.lastErrorLabel ? ` — ${next.publication.lastErrorLabel}` : ''}
              {next.publication.state === 'PUBLISHED' && next.publication.channelId && next.publication.messageId && (
                <>
                  {' · '}
                  <a
                    className="underline"
                    href={`https://discord.com/channels/${data.guildId}/${next.publication.channelId}/${next.publication.messageId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Ouvrir le message
                  </a>
                </>
              )}
            </p>
            {next.publication.state === 'PUBLISHED' && (
              <p className="hint">Les boutons Présent, Absent et Incertain sont sur le message, qui se met à jour à chaque modification.</p>
            )}
            {!preview && (next.publication.state === 'NOT_PUBLISHED' || next.publication.state === 'ERROR') && (
              <button className="btn btn-primary mt-3" onClick={() => void previewAnnounce()} disabled={busy || !data.available}>
                {next.publication.state === 'ERROR' ? 'Relancer l’envoi' : 'Publier sur Discord'}
              </button>
            )}
            {preview && (
              <div
                className="mt-3 space-y-3 rounded-lg border border-line bg-panel-2 p-4"
                role="group"
                aria-label="Aperçu avant publication"
              >
                <p className="label">Aperçu avant publication</p>
                <p className="text-sm">
                  <strong>Départ collectif — Wipe</strong> · {formatParis(next.startsAt)} · serveur : {next.serverName ?? 'À déterminer'} ·{' '}
                  {next.regionLabel}
                </p>
                {next.message && <p className="text-sm text-dim">{next.message}</p>}
                <p className="text-sm text-dim">
                  Boutons : Présent, Absent, Incertain, Qui vient ?.{' '}
                  {preview.willMention ? 'Le rôle choisi sera notifié une seule fois.' : 'Aucun rôle ne sera notifié.'} Rien n’est publié
                  avant votre confirmation ; aucun Wipe n’est lancé et les finances ne changent pas.
                </p>
                <div>
                  <label htmlFor="d-announce-channel" className="label">
                    Salon
                  </label>
                  <select
                    id="d-announce-channel"
                    className="input"
                    value={announceChannel}
                    onChange={(e) => setAnnounceChannel(e.target.value)}
                  >
                    {data.channels.map((c) => (
                      <option key={c.id} value={c.id} disabled={!c.botCanPost}>
                        #{c.name}
                        {c.botCanPost ? '' : ' (le bot ne peut pas y écrire)'}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button className="btn btn-primary" onClick={() => void publish()} disabled={busy}>
                    Confirmer la publication
                  </button>
                  <button className="btn" onClick={() => setPreview(null)} disabled={busy}>
                    Annuler
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      <section className="card p-6" aria-labelledby="dp-form">
        <h2 id="dp-form" className="text-lg font-display font-medium">
          {next ? 'Modifier le départ' : 'Planifier le prochain départ'}
        </h2>
        <form onSubmit={(e) => void save(e)} className="mt-4 space-y-5" noValidate>
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <label htmlFor="d-date" className="label">
                Date (heure de Paris)
              </label>
              <input id="d-date" type="date" className="input" value={form.date} onChange={(e) => set('date', e.target.value)} required />
              {err('startsAt')}
            </div>
            <div>
              <label htmlFor="d-time" className="label">
                Heure
              </label>
              <input id="d-time" type="time" className="input" value={form.time} onChange={(e) => set('time', e.target.value)} required />
            </div>
            <div>
              <label htmlFor="d-region" className="label">
                Région
              </label>
              <select id="d-region" className="input" value={form.region} onChange={(e) => set('region', e.target.value as 'EU' | 'NA')}>
                <option value="EU">Europe</option>
                <option value="NA">Amérique du Nord</option>
              </select>
              {err('region')}
            </div>
          </div>
          <Field
            label="Serveur de jeu (facultatif)"
            htmlFor="d-server"
            info={{
              what: 'Le nom du serveur ROB RUN où le clan se retrouve au départ.',
              why: 'Dire aux membres où aller. Tant qu’il est inconnu, « À déterminer » est affiché.',
              effect: 'Si le départ est déjà publié sur Discord, le message existant est mis à jour : rien n’est renvoyé.',
              recommended: 'laisser vide tant que le serveur n’est pas connu',
            }}
          >
            <input
              id="d-server"
              className="input"
              maxLength={80}
              value={form.serverName}
              onChange={(e) => set('serverName', e.target.value)}
              placeholder="À déterminer"
            />
            {err('serverName')}
          </Field>
          <Field
            label="Message pour le clan (facultatif)"
            htmlFor="d-msg"
            info={{
              what: 'Une consigne courte ajoutée au message du départ.',
              effect: 'Visible sur la fiche et dans le message Discord. Ne change ni la date, ni les rappels.',
            }}
          >
            <textarea
              id="d-msg"
              className="input min-h-20"
              maxLength={400}
              value={form.message}
              onChange={(e) => set('message', e.target.value)}
            />
            {err('message')}
          </Field>
          {!next && (
            <Field
              label="Rôle à prévenir (facultatif)"
              htmlFor="d-role"
              info={{
                what: 'Le rôle Discord mentionné quand le départ est publié.',
                why: 'Faire apparaître une notification chez les membres de ce rôle.',
                effect:
                  'La mention n’est envoyée qu’une seule fois, à la première publication. Modifier le départ ensuite ne re-mentionne personne.',
                requires: 'Le rôle doit être mentionnable sur Discord.',
              }}
            >
              <select id="d-role" className="input" value={form.mentionRoleId} onChange={(e) => set('mentionRoleId', e.target.value)}>
                <option value="">Aucun</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={busy || !form.date}>
              {next ? 'Enregistrer les modifications' : 'Planifier le départ'}
            </button>
            {next && !confirmCancel && (
              <button type="button" className="btn" onClick={() => setConfirmCancel(true)} disabled={busy}>
                Annuler le départ
              </button>
            )}
            {next && confirmCancel && (
              <>
                <button type="button" className="btn btn-primary" onClick={() => void cancel()} disabled={busy}>
                  Confirmer l’annulation
                </button>
                <button type="button" className="btn" onClick={() => setConfirmCancel(false)}>
                  Garder le départ
                </button>
              </>
            )}
          </div>
        </form>
      </section>

      <section className="card p-6" aria-labelledby="dp-set">
        <h2 id="dp-set" className="text-lg font-display font-medium">
          Publication Discord et rappels
        </h2>
        <div className="mt-4 space-y-4">
          <Field
            label="Salon de publication"
            htmlFor="d-channel"
            info={{
              what: 'Le salon Discord où le bot publie l’annonce du départ.',
              why: 'Prévenir le clan là où il discute déjà.',
              effect:
                'Rien n’est publié tant que vous ne cliquez pas sur « Publier sur Discord ». Choisir « Aucun » désactive les messages.',
              requires: 'Le bot doit avoir le droit d’écrire dans ce salon (les salons impossibles sont grisés).',
            }}
          >
            <select
              id="d-channel"
              className="input"
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
              disabled={!data.available}
            >
              <option value="">Aucun (pas de message Discord)</option>
              {data.channels.map((c) => (
                <option key={c.id} value={c.id} disabled={!c.botCanPost}>
                  #{c.name}
                  {c.botCanPost ? '' : ' (le bot ne peut pas y écrire)'}
                </option>
              ))}
            </select>
            {!data.available && <DiscordLinkStatus state={data.discord} onRetry={() => void load()} />}
          </Field>
          <fieldset className="rounded-lg border border-line bg-panel-2 p-3">
            <legend className="label px-1">Rappels avant le départ</legend>
            <p className="hint mb-2">
              Recommandé : 24 h, 1 h et 15 min. Chaque rappel est un message dans le salon, une seule fois, avec mention des présents.
            </p>
            <div className="flex flex-wrap gap-4">
              {data.offsets.map((o) => (
                <label key={o.value} className="flex items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    className="accent-[var(--color-crimson)]"
                    checked={offsets.includes(o.value)}
                    onChange={() => setOffsets((cur) => (cur.includes(o.value) ? cur.filter((x) => x !== o.value) : [...cur, o.value]))}
                  />
                  {o.label}
                </label>
              ))}
            </div>
            <p className="hint mt-2">S’applique aux prochains départs planifiés.</p>
          </fieldset>
          <button className="btn" onClick={() => void saveSettings()} disabled={busy}>
            Enregistrer les réglages
          </button>
        </div>
      </section>

      <section aria-labelledby="dp-hist" className="space-y-3">
        <h2 id="dp-hist" className="text-lg font-display font-medium">
          Historique des départs
        </h2>
        {data.history.length === 0 ? (
          <Empty>Aucun départ n’a encore été planifié.</Empty>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-dim">
                  <th className="p-3 font-normal">Date</th>
                  <th className="p-3 font-normal">Serveur</th>
                  <th className="p-3 font-normal">Statut</th>
                  <th className="p-3 font-normal">Réponses</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.history.map((h) => (
                  <tr key={h.eventId}>
                    <td className="p-3 tabular-nums">{formatParis(h.startsAt)}</td>
                    <td className="p-3">{h.serverName ?? 'À déterminer'}</td>
                    <td className="p-3">{STATUS[h.status]}</td>
                    <td className="p-3 tabular-nums text-dim">
                      {h.counts.present} / {h.counts.maybe} / {h.counts.absent}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
