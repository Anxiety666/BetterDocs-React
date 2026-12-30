'use client';

import { DiscordLinkStatus, type DiscordLinkState } from './ui/discord-link-status';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/client-api';
import { UNSAVED_MESSAGE } from '@/lib/use-unsaved-guard';
import { useFeedback } from './feedback';
import { Field } from './ui/setting';
import { Hint } from './hint';
import { Icon } from './icons';
import { Empty, ErrorBox, Loading } from './ui/states';
import { REMINDER_LABEL, REMINDER_OFFSETS, formatDuration, formatParis, type EventView, type ParticipantView } from './event-shared';

interface RoleOpt {
  id: string;
  name: string;
}
interface Settings {
  channelId: string | null;
  reminderOffsets: number[];
  available: boolean;
  discord: DiscordLinkState;
  channels: { id: string; name: string }[];
}
interface Draft {
  id: string | null;
  version: number;
  title: string;
  description: string;
  objective: string;
  date: string;
  time: string;
  durationMinutes: string;
  capacity: string;
  roleIds: string[];
  reminderOffsets: number[];
  publish: boolean;
  organizerId: string;
}
const blank = (offsets: number[]): Draft => ({
  id: null,
  version: 0,
  title: '',
  description: '',
  objective: '',
  date: '',
  time: '20:00',
  durationMinutes: '120',
  capacity: '',
  roleIds: [],
  reminderOffsets: offsets,
  publish: false,
  organizerId: '',
});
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
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

function Editor({
  draft,
  roles,
  csrf,
  settings,
  canPublish,
  organizers,
  onClose,
  onSaved,
}: {
  draft: Draft;
  roles: RoleOpt[];
  csrf: string;
  settings: Settings | null;
  canPublish: boolean;
  organizers: { id: string; name: string }[] | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const fb = useFeedback();
  const ref = useRef<HTMLDialogElement>(null);
  const [d, setD] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Message d'erreur affiché DANS la fenêtre : les notifications flottantes passent derrière une fenêtre modale et resteraient invisibles.
  const [formError, setFormError] = useState<string | null>(null);
  const [advOpen, setAdvOpen] = useState(Boolean(draft.id));
  const bannerRef = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const [initial] = useState(() => JSON.stringify(d));
  const dirty = JSON.stringify(d) !== initial;
  const askClose = () => {
    if (dirty && !window.confirm(UNSAVED_MESSAGE)) return;
    ref.current?.close();
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return; // protection contre le double envoi
    setBusy(true);
    setErrors({});
    setFormError(null);
    const common = {
      title: d.title,
      description: d.description,
      objective: d.objective,
      startsAtLocal: `${d.date}T${d.time}`,
      durationMinutes: d.durationMinutes ? Number(d.durationMinutes) : null,
      capacity: d.capacity ? Number(d.capacity) : null,
      roleIds: d.roleIds,
      reminderOffsets: d.reminderOffsets,
      ...(d.organizerId ? { organizerId: d.organizerId } : {}),
    };
    const r = d.id
      ? await api(`/api/events/${d.id}`, csrf, { method: 'PATCH', json: { expectedVersion: d.version, ...common } })
      : await api('/api/events', csrf, { method: 'POST', json: { ...common, publishToDiscord: d.publish } });
    setBusy(false);
    if (r.ok) {
      const over = (r.data as { overCapacity?: number }).overCapacity;
      fb.success(
        d.id
          ? 'Opération modifiée. Les participants sont prévenus sur Discord si la date, l’heure ou les places ont changé.'
          : 'Opération créée.',
      );
      if (over)
        fb.info(
          `Attention : ${over} personne(s) déjà « présent(es) » dépassent le nombre de places. Personne n’est retiré automatiquement.`,
        );
      onSaved();
      ref.current?.close();
      return;
    }
    const champs = (r.body as { champs?: { field: string; message: string }[] } | null)?.champs;
    if (champs) setErrors(Object.fromEntries(champs.map((c) => [c.field, c.message])));
    // Un champ fautif rangé dans « Réglages avancés » : la section s'ouvre pour qu'il soit visible.
    if (champs?.some((c) => ['capacity', 'organizerId', 'roleIds', 'reminderOffsets'].includes(c.field))) setAdvOpen(true);
    setFormError(
      champs?.length
        ? `${r.message} Corrigez : ${champs.map((c) => c.message).join(' · ')}`
        : r.message || 'L’opération n’a pas pu être enregistrée. Vérifiez les champs puis réessayez.',
    );
    window.setTimeout(() => bannerRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 0);
    fb.error(r.message);
    if (r.status === 409) onSaved();
  }
  const err = (k: string) => errors[k] && <p className="mt-1 text-xs text-signal">{errors[k]}</p>;

  return (
    <dialog
      ref={ref}
      aria-labelledby="op-edit"
      onClose={onClose}
      onCancel={(e) => {
        if (dirty && !window.confirm(UNSAVED_MESSAGE)) e.preventDefault();
      }}
      className="card m-auto max-h-[92vh] w-[min(44rem,calc(100vw-1.5rem))] overflow-y-auto !bg-panel p-0 text-fg backdrop:bg-black/70"
    >
      <form onSubmit={(e) => void save(e)} className="space-y-5 p-6" noValidate>
        <div className="flex items-start justify-between gap-4">
          <h2 id="op-edit" className="text-lg font-display font-medium">
            {d.id ? 'Modifier l’opération' : 'Nouvelle opération'}
          </h2>
          <button type="button" className="btn !p-2" aria-label="Fermer" onClick={askClose}>
            <Icon name="close" className="size-4" />
          </button>
        </div>
        {formError && (
          <div ref={bannerRef} role="alert" className="rounded-lg border border-signal/50 bg-signal/10 p-3 text-sm text-fg">
            <p className="font-medium">L’opération n’est pas enregistrée</p>
            <p className="mt-1 text-dim">{formError}</p>
          </div>
        )}
        <Field
          label="Titre de l’opération"
          htmlFor="o-title"
          info={{
            what: 'Le nom que les membres voient dans la liste et sur Discord.',
            why: 'Permettre de reconnaître l’opération d’un coup d’œil.',
            recommended: 'court et précis, par exemple « Braquage de la banque, soirée »',
          }}
        >
          <input id="o-title" className="input" maxLength={120} value={d.title} onChange={(e) => set('title', e.target.value)} />
          {err('title')}
        </Field>
        <Field
          label="Objectif"
          htmlFor="o-obj"
          info={{
            what: 'Ce que le clan doit accomplir, en une phrase.',
            why: 'Les membres décident de venir ou non d’après cette phrase.',
          }}
        >
          <input id="o-obj" className="input" maxLength={400} value={d.objective} onChange={(e) => set('objective', e.target.value)} />
          {err('objective')}
        </Field>
        <Field
          label="Détails (facultatif)"
          htmlFor="o-desc"
          info={{
            what: 'Consignes, équipement à prévoir, point de rendez-vous.',
            effect: 'Affiché sur la fiche de l’opération et dans le message Discord s’il est publié.',
          }}
        >
          <textarea
            id="o-desc"
            className="input min-h-24"
            maxLength={4000}
            value={d.description}
            onChange={(e) => set('description', e.target.value)}
          />
          {err('description')}
        </Field>
        <p className="hint -mb-2">
          Date et heure : toujours à l’heure de Paris. Les membres voient l’heure et un compte à rebours ; une date passée est refusée.
        </p>
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="o-date" className="label">
              Date (heure de Paris)
            </label>
            <input id="o-date" type="date" className="input" value={d.date} onChange={(e) => set('date', e.target.value)} />
            {err('startsAt')}
          </div>
          <div>
            <label htmlFor="o-time" className="label">
              Heure
            </label>
            <input id="o-time" type="time" className="input" value={d.time} onChange={(e) => set('time', e.target.value)} />
          </div>
          <div>
            <label htmlFor="o-dur" className="label">
              Durée (min)
            </label>
            <input
              id="o-dur"
              type="number"
              min={5}
              max={1440}
              className="input"
              value={d.durationMinutes}
              onChange={(e) => set('durationMinutes', e.target.value)}
            />
            {err('durationMinutes')}
          </div>
        </div>
        <details className="rounded-lg border border-line px-4" open={advOpen} onToggle={(e) => setAdvOpen(e.currentTarget.open)}>
          <summary className="flex py-3 cursor-pointer items-center text-sm font-medium">
            <span aria-hidden className="mr-2 text-dim">
              +
            </span>
            Réglages avancés : organisateur, places, visibilité, rappels
          </summary>
          <div className="space-y-5 pb-4 pt-1">
            <p className="hint">
              Valeurs recommandées : vous comme organisateur, places illimitées, visible par tous les membres autorisés, rappels cochés par
              défaut. Vous n’avez rien à changer ici pour une opération classique.
            </p>
            {organizers && (
              <div>
                <label htmlFor="o-org" className="label">
                  Organisateur
                </label>
                <select id="o-org" className="input" value={d.organizerId} onChange={(e) => set('organizerId', e.target.value)}>
                  <option value="">{d.id ? 'Inchangé' : 'Moi'}</option>
                  {organizers.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
                <p className="hint">La personne qui anime l’opération. Elle pourra la modifier et l’annuler.</p>
              </div>
            )}
            <div className="max-w-48">
              <label htmlFor="o-cap" className="label">
                Nombre de places
                <Hint label="nombre de places">
                  Limite les réponses « Présent ». Quand c’est complet, personne d’autre ne peut s’inscrire (pas de liste d’attente). Vous
                  pouvez augmenter le nombre de places plus tard : les participants sont prévenus sur Discord.
                </Hint>
              </label>
              <input
                id="o-cap"
                type="number"
                min={1}
                max={500}
                className="input"
                placeholder="Illimité"
                value={d.capacity}
                onChange={(e) => set('capacity', e.target.value)}
              />
              <p className="hint">Quand c’est complet, les réponses « Présent » sont refusées. Laissez vide pour ne pas limiter.</p>
              {err('capacity')}
            </div>
            <fieldset className="rounded-lg border border-line bg-panel-2 p-3">
              <legend className="label px-1">
                Qui peut voir l’opération
                <Hint label="visibilité">
                  Sans rôle coché, tous les membres autorisés à voir les opérations la voient. Avec des rôles cochés, seuls les détenteurs
                  de ces rôles la voient, et elle ne peut être publiée que dans un salon Discord réservé aux mêmes personnes.
                </Hint>
              </legend>
              <p className="hint mb-2">
                Sans rôle coché : tous les membres autorisés. Avec des rôles : seulement les détenteurs de ces rôles.
              </p>
              <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                {roles.map((r) => (
                  <label key={r.id} className="flex items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      className="accent-[var(--color-crimson)]"
                      checked={d.roleIds.includes(r.id)}
                      onChange={() => set('roleIds', toggle(d.roleIds, r.id))}
                    />
                    {r.name}
                  </label>
                ))}
              </div>
              {err('roleIds')}
            </fieldset>
            <fieldset className="rounded-lg border border-line bg-panel-2 p-3">
              <legend className="label px-1">
                Rappels sur Discord
                <Hint label="rappels">
                  Un message est envoyé dans le salon de l’opération avant le départ, avec une mention des personnes présentes ou
                  incertaines. Il n’est envoyé que si l’opération est publiée sur Discord.
                </Hint>
              </legend>
              <div className="flex flex-wrap gap-4">
                {REMINDER_OFFSETS.map((o) => (
                  <label key={o} className="flex items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      className="accent-[var(--color-crimson)]"
                      checked={d.reminderOffsets.includes(o)}
                      onChange={() => set('reminderOffsets', toggle(d.reminderOffsets, o))}
                    />
                    {REMINDER_LABEL[o]}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </details>
        {!d.id && canPublish && (
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-[var(--color-crimson)]"
              checked={d.publish}
              disabled={!settings?.channelId}
              onChange={(e) => set('publish', e.target.checked)}
            />
            <span>
              Publier sur Discord, avec des boutons pour répondre
              <span className="hint block !mt-0.5">
                {settings?.channelId
                  ? 'Le bot publie dans le salon des opérations. Si l’opération est réservée à des rôles, ce salon doit l’être aussi.'
                  : 'Aucun salon configuré : voir « Réglages » en bas de page.'}
              </span>
            </span>
          </label>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={askClose}>
            Annuler
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
            {busy ? 'Enregistrement…' : d.id ? 'Enregistrer' : 'Créer l’opération'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function Attendance({ ev, csrf, onDone }: { ev: EventView; csrf: string; onDone: () => void }) {
  const fb = useFeedback();
  const [list, setList] = useState<ParticipantView[] | null>(null);
  const [marks, setMarks] = useState<Record<string, 'ATTENDED' | 'NO_SHOW' | null>>({});
  useEffect(() => {
    void api<{ participants: ParticipantView[] }>(`/api/events/${ev.id}`, csrf).then((r) => {
      if (!r.ok) return;
      const p = r.data.participants.filter((x) => x.response === 'PRESENT' && x.memberId);
      setList(p);
      setMarks(Object.fromEntries(p.map((x) => [x.memberId!, x.attendance])));
    });
  }, [ev.id, csrf]);
  if (!list) return <Loading />;
  if (list.length === 0) return <p className="hint">Personne n’avait répondu « Présent ».</p>;
  async function save() {
    const entries = Object.entries(marks).map(([memberId, attendance]) => ({ memberId, attendance }));
    const r = await api(`/api/events/${ev.id}/attendance`, csrf, { method: 'POST', json: { entries } });
    if (r.ok) {
      fb.success('Présences enregistrées.');
      onDone();
    } else fb.error(r.message);
  }
  return (
    <div className="space-y-2">
      <ul className="space-y-1">
        {list.map((p) => (
          <li key={p.memberId} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{p.name}</span>
            <select
              className="input !w-auto !py-1"
              aria-label={`Présence de ${p.name}`}
              value={marks[p.memberId!] ?? ''}
              onChange={(e) => setMarks((m) => ({ ...m, [p.memberId!]: (e.target.value || null) as 'ATTENDED' | 'NO_SHOW' | null }))}
            >
              <option value="">Non renseigné</option>
              <option value="ATTENDED">Était présent</option>
              <option value="NO_SHOW">Absent sans prévenir</option>
            </select>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-primary !py-1.5" onClick={() => void save()}>
        Enregistrer les présences
      </button>
    </div>
  );
}

function SettingsPanel({ csrf, onSaved }: { csrf: string; onSaved: (s: Settings) => void }) {
  const fb = useFeedback();
  const [s, setS] = useState<Settings | null>(null);
  useEffect(() => {
    void api<Settings>('/api/admin/events', csrf).then((r) => {
      if (r.ok) {
        setS(r.data);
        onSaved(r.data);
      }
    });
  }, [csrf, onSaved]);
  if (!s) return <Loading />;
  async function save() {
    if (!s) return;
    const r = await api<Settings>('/api/admin/events', csrf, {
      method: 'PUT',
      json: { channelId: s.channelId, reminderOffsets: s.reminderOffsets },
    });
    if (r.ok) fb.success('Réglages enregistrés.');
    else fb.error(r.message);
  }
  return (
    <div className="card space-y-4 p-5">
      <h2 className="text-base font-display font-medium">Réglages</h2>
      {!s.available && <DiscordLinkStatus state={s.discord} onRetry={() => window.location.reload()} />}
      <div>
        <label htmlFor="s-chan" className="label">
          Salon Discord des opérations
        </label>
        <select id="s-chan" className="input" value={s.channelId ?? ''} onChange={(e) => setS({ ...s, channelId: e.target.value || null })}>
          <option value="">Aucun (pas de publication sur Discord)</option>
          {s.channels.map((c) => (
            <option key={c.id} value={c.id}>
              #{c.name}
            </option>
          ))}
        </select>
        <p className="hint">
          Le bot doit pouvoir y écrire. Il refuse de publier une opération réservée à des rôles dans un salon que d’autres peuvent voir.
        </p>
      </div>
      <fieldset>
        <legend className="label">Rappels proposés par défaut</legend>
        <div className="mt-1 flex flex-wrap gap-4">
          {REMINDER_OFFSETS.map((o) => (
            <label key={o} className="flex items-center gap-1.5 text-sm">
              <input
                type="checkbox"
                className="accent-[var(--color-crimson)]"
                checked={s.reminderOffsets.includes(o)}
                onChange={() =>
                  setS({
                    ...s,
                    reminderOffsets: s.reminderOffsets.includes(o) ? s.reminderOffsets.filter((x) => x !== o) : [...s.reminderOffsets, o],
                  })
                }
              />
              {REMINDER_LABEL[o]}
            </label>
          ))}
        </div>
      </fieldset>
      <button type="button" className="btn btn-primary" onClick={() => void save()}>
        Enregistrer les réglages
      </button>
    </div>
  );
}

export function OperationsAdmin({
  csrfToken,
  roles,
  can,
  prefill,
}: {
  csrfToken: string;
  roles: RoleOpt[];
  can: { create: boolean; manage: boolean };
  /** Brouillon proposé depuis ZOBIUM STRATEGY : jamais publié automatiquement (publication décochée, rien n'est créé avant l'envoi du formulaire). */
  prefill?: { title: string; objective: string; description: string } | undefined;
}) {
  const fb = useFeedback();
  const [events, setEvents] = useState<EventView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(() =>
    prefill && can.create
      ? { ...blank([1440, 60]), title: prefill.title, objective: prefill.objective, description: prefill.description }
      : null,
  );
  const [marking, setMarking] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [organizers, setOrganizers] = useState<{ id: string; name: string }[] | null>(null);
  const load = useCallback(async () => {
    const [up, past] = await Promise.all([
      api<{ events: EventView[] }>('/api/events', csrfToken),
      api<{ events: EventView[] }>('/api/events/history?pageSize=10', csrfToken),
    ]);
    if (up.ok && past.ok) {
      setEvents([...up.data.events, ...past.data.events].filter((e) => e.canManage));
      setError(null);
    } else setError(up.ok ? (past.ok ? '' : past.message) : up.message);
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    // Sélecteur proposé seulement si le serveur l'autorise (events.update + members.view) ; sinon 403 et rien n'est affiché.
    void api<{ organizers: { id: string; name: string }[] }>('/api/events/organizers', csrfToken).then((r) =>
      setOrganizers(r.ok ? r.data.organizers : null),
    );
  }, [csrfToken]);

  const edit = (e: EventView) => {
    const p = parisParts(e.startsAt);
    setDraft({
      id: e.id,
      version: e.version,
      title: e.title,
      description: e.description,
      objective: e.objective,
      date: p.date,
      time: p.time,
      durationMinutes: String(e.durationMinutes ?? 120),
      capacity: e.capacity ? String(e.capacity) : '',
      roleIds: e.roleIds,
      reminderOffsets: e.reminderOffsets,
      publish: false,
      organizerId: '',
    });
  };
  async function cancel(e: EventView) {
    const ok = await fb.confirm({
      title: 'Annuler l’opération',
      message: `« ${e.title} » sera annulée. Les participants qui avaient répondu seront prévenus sur Discord si elle y est publiée. Cette action est définitive.`,
      confirmLabel: 'Annuler l’opération',
      cancelLabel: 'Garder',
      danger: true,
    });
    if (!ok) return;
    const r = await api(`/api/events/${e.id}/cancel`, csrfToken, { method: 'POST', json: { expectedVersion: e.version } });
    if (r.ok) fb.success('Opération annulée.');
    else fb.error(r.message);
    void load();
  }
  const onSettings = useCallback((s: Settings) => setSettings(s), []);

  return (
    <div className="space-y-6">
      {can.create && (
        <div>
          <button type="button" className="btn btn-primary" onClick={() => setDraft(blank(settings?.reminderOffsets ?? [1440, 60]))}>
            <Icon name="plus" className="size-4" /> Nouvelle opération
          </button>
        </div>
      )}
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {!events ? (
        !error && <Loading />
      ) : events.length === 0 ? (
        <Empty>
          Aucune opération à gérer pour le moment. Cliquez sur « Nouvelle opération » pour créer la première : choisissez une date, un
          objectif et, si besoin, un nombre de places.
        </Empty>
      ) : (
        <ul className="space-y-3">
          {events.map((e) => (
            <li key={e.id} className="card space-y-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">
                    {e.title}
                    {e.phase === 'cancelled' && <span className="ml-2 text-sm text-signal">Annulée</span>}
                  </p>
                  <p className="text-sm text-dim">
                    {formatParis(e.startsAt)} · {formatDuration(e.durationMinutes)} · {e.counts.present} présent
                    {e.counts.present > 1 ? 's' : ''}
                    {e.capacity !== null && ` sur ${e.capacity} places`}
                  </p>
                  {e.discord && (
                    <p className="text-xs text-muted">
                      Discord : {e.discord.status === 'PUBLISHED' ? 'publiée' : e.discord.status === 'ERROR' ? 'en erreur' : 'en attente'}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {e.phase === 'upcoming' && (
                    <>
                      <button type="button" className="btn !py-1.5" onClick={() => edit(e)}>
                        Modifier
                      </button>
                      <button type="button" className="btn btn-danger !py-1.5" onClick={() => void cancel(e)}>
                        Annuler
                      </button>
                    </>
                  )}
                  {(e.phase === 'started' || e.phase === 'past') && (
                    <button
                      type="button"
                      className="btn !py-1.5"
                      aria-expanded={marking === e.id}
                      onClick={() => setMarking(marking === e.id ? null : e.id)}
                    >
                      Marquer les présences
                    </button>
                  )}
                </div>
              </div>
              {marking === e.id && <Attendance ev={e} csrf={csrfToken} onDone={() => setMarking(null)} />}
            </li>
          ))}
        </ul>
      )}
      {can.manage && <SettingsPanel csrf={csrfToken} onSaved={onSettings} />}
      {draft && (
        <Editor
          draft={draft}
          roles={roles}
          csrf={csrfToken}
          settings={settings}
          organizers={organizers}
          canPublish={can.create}
          onClose={() => setDraft(null)}
          onSaved={() => void load()}
        />
      )}
    </div>
  );
}
