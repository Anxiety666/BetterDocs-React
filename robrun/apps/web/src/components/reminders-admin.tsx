'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { useFeedback } from './feedback';
import { SettingHelp } from './ui/setting';
import { ErrorBox, Loading } from './ui/states';

type State = 'eligible' | 'too_soon' | 'max_reached' | 'dm_closed' | 'pending';
interface Member {
  id: string;
  name: string;
  roles: string[];
  seniorityDays: number;
  state: State;
  sentCount: number;
  lastSentAt: string | null;
}
interface Settings {
  autoEnabled: boolean;
  minIntervalDays: number;
  maxReminders: number;
  graceDays: number;
  customMessage: string | null;
}
interface HistoryItem {
  id: string;
  name: string;
  kind: string;
  status: string;
  errorCode: string | null;
  createdAt: string;
  sentAt: string | null;
  actorName: string | null;
}
interface Overview {
  settings: Settings;
  total: number;
  eligible: number;
  optedOut: number;
  members: Member[];
  history: HistoryItem[];
  limits: { maxBatch: number; maxCustomLength: number };
}
interface Preview {
  embeds: { title: string; description: string; footer?: { text: string } }[];
  components: { components: { label: string; url?: string }[] }[];
}

const STATE_LABEL: Record<State, string> = {
  eligible: 'Peut être rappelé',
  too_soon: 'Rappelé récemment',
  max_reached: 'Maximum atteint',
  dm_closed: 'Messages privés fermés',
  pending: 'Envoi en cours',
};
const STATUS_LABEL: Record<string, string> = {
  PENDING: 'En attente',
  SENDING: 'Envoi en cours',
  SENT: 'Envoyé',
  FAILED: 'Échec',
  CANCELLED: 'Annulé',
};
const ERROR_LABEL: Record<string, string> = {
  dm_closed: 'Messages privés fermés',
  user_not_found: 'Compte introuvable',
  discord_unavailable: 'Discord injoignable',
  rejected: 'Refusé par Discord',
  not_eligible: 'N’était plus concerné',
  opted_out: 'A refusé les rappels',
  auto_disabled: 'Envoi automatique désactivé',
  actor_not_authorized: 'Droit retiré à l’expéditeur',
  error: 'Erreur interne',
};

/** Rappels privés : liste des membres qui n'ont jamais utilisé le site, aperçu, envoi confirmé, envoi automatique et historique. */
export function RemindersAdmin({ csrfToken }: { csrfToken: string }) {
  const feedback = useFeedback();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);

  const load = useCallback(async () => {
    const r = await api<Overview>('/api/admin/reminders', csrfToken);
    if (!r.ok) return setError(r.message);
    setError(null);
    setData(r.data);
    setDraft((d) => d ?? r.data.settings);
    setSelected((s) => new Set([...s].filter((id) => r.data.members.some((m) => m.id === id && m.state === 'eligible'))));
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  // L'envoi se fait par le bot : l'historique se met à jour tout seul tant que des rappels sont en attente.
  const hasOpen = data?.history.some((h) => h.status === 'PENDING' || h.status === 'SENDING') ?? false;
  useEffect(() => {
    if (!hasOpen) return;
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [hasOpen, load]);

  const eligible = useMemo(() => data?.members.filter((m) => m.state === 'eligible') ?? [], [data]);
  if (error && !data) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!data || !draft) return <Loading />;

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else if (n.size < data.limits.maxBatch) n.add(id);
      return n;
    });
  const selectAll = () => setSelected(new Set(eligible.slice(0, data.limits.maxBatch).map((m) => m.id)));

  const showPreview = async (message: string | null | undefined) => {
    const r = await api<{ message: Preview }>('/api/admin/reminders/preview', csrfToken, {
      method: 'POST',
      json: message === undefined ? {} : { message },
    });
    if (!r.ok) return feedback.error(r.message);
    setPreview(r.data.message);
  };

  const sendNow = async () => {
    const count = selected.size;
    if (count === 0) return;
    const ok = await feedback.confirm({
      title: `Envoyer ${count} rappel${count > 1 ? 's' : ''} privé${count > 1 ? 's' : ''} ?`,
      message: `Chaque membre sélectionné recevra un message privé individuel du bot, avec un lien vers le site. Destinataires : ${count}. Les membres qui ont refusé les rappels ou dont les messages privés sont fermés ne sont jamais relancés.`,
      confirmLabel: `Envoyer à ${count} membre${count > 1 ? 's' : ''}`,
    });
    if (!ok) return;
    setBusy(true);
    const r = await api<{ queued: number; skipped: number }>('/api/admin/reminders/send', csrfToken, {
      method: 'POST',
      json: { userIds: [...selected], confirmCount: count },
    });
    setBusy(false);
    if (!r.ok) return feedback.error(r.message);
    feedback.success(
      r.data.queued > 0
        ? `${r.data.queued} rappel${r.data.queued > 1 ? 's' : ''} mis en file : le bot les envoie un par un.${r.data.skipped ? ` ${r.data.skipped} ignoré${r.data.skipped > 1 ? 's' : ''} (déjà rappelé ou plus concerné).` : ''}`
        : 'Aucun rappel mis en file : les membres sélectionnés ne sont plus concernés.',
    );
    setSelected(new Set());
    await load();
  };

  const saveSettings = async () => {
    setBusy(true);
    const r = await api<{ settings: Settings }>('/api/admin/reminders/settings', csrfToken, { method: 'PUT', json: draft });
    setBusy(false);
    if (!r.ok) return feedback.error(r.message);
    setDraft(r.data.settings);
    feedback.success('Réglages enregistrés.');
    await load();
  };

  const dirty = JSON.stringify(draft) !== JSON.stringify(data.settings);

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Résumé">
        <Stat label="Membres concernés" value={data.total} />
        <Stat label="Peuvent être rappelés" value={data.eligible} />
        <Stat label="Ont refusé les rappels" value={data.optedOut} />
        <Stat label="Envoi automatique" value={data.settings.autoEnabled ? 'Activé' : 'Désactivé'} />
      </section>

      <section className="card p-4 md:p-5" aria-labelledby="rem-list">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="rem-list" className="text-base font-medium">
              Membres qui n’ont jamais utilisé le site
            </h2>
            <p className="hint">Hors robots et hors membres déjà connectés. Au plus {data.limits.maxBatch} destinataires par envoi.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={selectAll} disabled={eligible.length === 0 || busy}>
              Tout sélectionner
            </button>
            <button type="button" className="btn" onClick={() => setSelected(new Set())} disabled={selected.size === 0 || busy}>
              Tout désélectionner
            </button>
            <button type="button" className="btn" onClick={() => void showPreview(undefined)}>
              Aperçu du message
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void sendNow()} disabled={selected.size === 0 || busy}>
              Envoyer un rappel privé{selected.size > 0 ? ` (${selected.size})` : ''}
            </button>
          </div>
        </div>
        {data.members.length === 0 ? (
          <p className="mt-4 text-sm text-dim">Aucun membre concerné pour le moment : tout le monde a déjà utilisé le site.</p>
        ) : (
          <>
            <ul className="mt-4 space-y-2 md:hidden" aria-label="Membres à rappeler">
              {data.members.map((m) => (
                <li key={m.id} className="da-cell flex items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-1 size-5"
                    aria-label={`Sélectionner ${m.name}`}
                    checked={selected.has(m.id)}
                    disabled={m.state !== 'eligible' || busy}
                    onChange={() => toggle(m.id)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{m.name}</span>
                    <span className="block text-xs text-dim">
                      {m.roles.join(', ') || '—'} · depuis {m.seniorityDays} j
                    </span>
                    <span className="block text-xs text-dim">
                      {STATE_LABEL[m.state]}
                      {m.sentCount > 0 ? ` · ${m.sentCount} rappel${m.sentCount > 1 ? 's' : ''}` : ''}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full min-w-[34rem] text-left text-sm">
                <thead className="text-muted">
                  <tr>
                    <th className="w-10 py-2" aria-label="Sélection" />
                    <th className="py-2 pr-3 font-medium">Pseudo</th>
                    <th className="py-2 pr-3 font-medium">Rôle</th>
                    <th className="py-2 pr-3 font-medium">
                      <span className="sm:hidden">Depuis</span>
                      <span className="hidden sm:inline">Ancienneté</span>
                    </th>
                    <th className="py-2 font-medium">État</th>
                  </tr>
                </thead>
                <tbody>
                  {data.members.map((m) => (
                    <tr key={m.id} className="border-t border-line">
                      <td className="py-2">
                        <input
                          type="checkbox"
                          aria-label={`Sélectionner ${m.name}`}
                          checked={selected.has(m.id)}
                          disabled={m.state !== 'eligible' || busy}
                          onChange={() => toggle(m.id)}
                        />
                      </td>
                      <td className="py-2 pr-3 font-medium">{m.name}</td>
                      <td className="py-2 pr-3 text-dim">{m.roles.join(', ') || '—'}</td>
                      <td className="py-2 pr-3 tabular-nums text-dim">{m.seniorityDays} j</td>
                      <td className="py-2 text-dim">
                        {STATE_LABEL[m.state]}
                        {m.sentCount > 0 && (
                          <span className="hint block">
                            {m.sentCount} rappel{m.sentCount > 1 ? 's' : ''} · dernier le {formatDate(m.lastSentAt)}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className="card space-y-4 p-4 md:p-5" aria-labelledby="rem-settings">
        <h2 id="rem-settings" className="text-base font-medium">
          Envoi automatique
        </h2>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={draft.autoEnabled}
            onChange={(e) => setDraft({ ...draft, autoEnabled: e.target.checked })}
          />
          <span className="font-medium">Envoyer automatiquement les rappels</span>
        </label>
        <SettingHelp
          info={{
            what: `Le bot écrit en message privé aux membres qui ne se sont jamais connectés au site : au plus un rappel tous les ${draft.minIntervalDays} jours, ${draft.maxReminders} rappels maximum par membre, rien pendant les ${draft.graceDays} premiers jours.`,
            why: 'Faire venir sur le site les membres qui ne l’ont jamais ouvert, sans que vous ayez à les relancer à la main.',
            effect:
              'Activé : des messages privés partent seuls, dans les limites ci-dessus. Désactivé : rien ne part sans votre clic sur « Envoyer ». Un membre qui refuse n’est jamais relancé.',
            recommended: 'laisser désactivé tant que vous n’avez pas vu l’aperçu du message',
            requires: 'Le droit « rappels » et la liste des membres ; votre droit est revérifié à chaque envoi.',
          }}
        />
        <details className="rounded-lg border border-line px-4">
          <summary className="flex cursor-pointer items-center py-3 text-sm font-medium">
            <span aria-hidden className="mr-2 text-dim">
              +
            </span>
            Réglages avancés : texte du message et fréquence
            <span className="ml-2 text-xs font-normal text-dim">· les valeurs par défaut conviennent à la plupart des clans</span>
          </summary>
          <div className="space-y-4 pb-4 pt-1">
            <div>
              <label htmlFor="rem-msg" className="label">
                Message personnalisé
              </label>
              <textarea
                id="rem-msg"
                className="input min-h-32"
                maxLength={data.limits.maxCustomLength}
                placeholder="Laisser vide pour utiliser le message par défaut. {pseudo} est remplacé par le pseudo du membre."
                value={draft.customMessage ?? ''}
                onChange={(e) => setDraft({ ...draft, customMessage: e.target.value || null })}
              />
              <p className="hint">
                Recommandé : laisser vide, le message par défaut explique le site en deux phrases. Ni lien ni mention : les boutons « Se
                connecter », conditions et confidentialité sont ajoutés automatiquement.
              </p>
              <button type="button" className="btn mt-2" onClick={() => void showPreview(draft.customMessage ?? null)}>
                Aperçu avec ce texte
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <NumberField
                id="rem-interval"
                label="Délai entre deux rappels (jours)"
                hint="Recommandé : 7 jours. Plus court = le membre est dérangé plus souvent ; plus long = il est relancé plus rarement."
                value={draft.minIntervalDays}
                min={1}
                max={90}
                onChange={(v) => setDraft({ ...draft, minIntervalDays: v })}
              />
              <NumberField
                id="rem-max"
                label="Nombre maximal de rappels par membre"
                hint="Recommandé : 3. Une fois ce nombre atteint, le membre n’est plus jamais sollicité."
                value={draft.maxReminders}
                min={1}
                max={10}
                onChange={(v) => setDraft({ ...draft, maxReminders: v })}
              />
              <NumberField
                id="rem-grace"
                label="Délai d’accueil (jours)"
                hint="Recommandé : 7 jours. Laisse à un nouvel arrivant le temps de découvrir le site seul avant tout rappel."
                value={draft.graceDays}
                min={0}
                max={365}
                onChange={(v) => setDraft({ ...draft, graceDays: v })}
              />
            </div>
          </div>
        </details>
        <div>
          <button type="button" className="btn btn-primary" onClick={() => void saveSettings()} disabled={!dirty || busy}>
            Enregistrer les réglages
          </button>
          {!dirty && <span className="hint ml-3">Aucune modification à enregistrer.</span>}
        </div>
      </section>

      <section className="card p-4 md:p-5" aria-labelledby="rem-history">
        <h2 id="rem-history" className="text-base font-medium">
          Historique des rappels
        </h2>
        {data.history.length === 0 ? (
          <p className="mt-3 text-sm text-dim">Aucun rappel envoyé pour le moment.</p>
        ) : (
          <>
            <ul className="mt-3 space-y-2 md:hidden" aria-label="Historique des rappels">
              {data.history.map((h) => (
                <li key={h.id} className="da-cell">
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-medium">{h.name}</span>
                    <span className={`text-xs ${h.status === 'FAILED' ? 'text-signal' : h.status === 'SENT' ? 'text-ok' : 'text-dim'}`}>
                      {STATUS_LABEL[h.status] ?? h.status}
                    </span>
                  </span>
                  <span className="block text-xs tabular-nums text-dim">
                    {formatDate(h.sentAt ?? h.createdAt)} ·{' '}
                    {h.kind === 'AUTO' ? 'Automatique' : `Manuel${h.actorName ? ` · ${h.actorName}` : ''}`}
                  </span>
                  {h.errorCode && <span className="hint block">{ERROR_LABEL[h.errorCode] ?? h.errorCode}</span>}
                </li>
              ))}
            </ul>
            <div className="mt-3 hidden overflow-x-auto md:block">
              <table className="w-full min-w-[34rem] text-left text-sm">
                <thead className="text-muted">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Date</th>
                    <th className="py-2 pr-3 font-medium">Membre</th>
                    <th className="py-2 pr-3 font-medium">Origine</th>
                    <th className="py-2 font-medium">Résultat</th>
                  </tr>
                </thead>
                <tbody>
                  {data.history.map((h) => (
                    <tr key={h.id} className="border-t border-line">
                      <td className="py-2 pr-3 tabular-nums text-dim">{formatDate(h.sentAt ?? h.createdAt)}</td>
                      <td className="py-2 pr-3 font-medium">{h.name}</td>
                      <td className="py-2 pr-3 text-dim">
                        {h.kind === 'AUTO' ? 'Automatique' : `Manuel${h.actorName ? ` · ${h.actorName}` : ''}`}
                      </td>
                      <td className={`py-2 ${h.status === 'FAILED' ? 'text-signal' : h.status === 'SENT' ? 'text-ok' : 'text-dim'}`}>
                        {STATUS_LABEL[h.status] ?? h.status}
                        {h.errorCode && <span className="hint block">{ERROR_LABEL[h.errorCode] ?? h.errorCode}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {preview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Aperçu du message privé"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center"
          onClick={() => setPreview(null)}
        >
          <div className="card max-h-[90vh] w-full max-w-lg overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
            <p className="eyebrow">Aperçu : rien n’est envoyé</p>
            <div className="mt-3 border-l-4 border-crimson-deep pl-3">
              <h3 className="font-medium">{preview.embeds[0]?.title}</h3>
              <p className="mt-2 whitespace-pre-wrap text-sm text-dim">{preview.embeds[0]?.description}</p>
              <p className="hint mt-2">{preview.embeds[0]?.footer?.text}</p>
            </div>
            <div className="mt-4 flex flex-wrap gap-2" aria-label="Boutons du message">
              {preview.components[0]?.components.map((b) => (
                <span key={b.label} className="btn pointer-events-none" aria-hidden="true">
                  {b.label}
                </span>
              ))}
            </div>
            <button type="button" className="btn btn-primary mt-5" autoFocus onClick={() => setPreview(null)}>
              Fermer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="card p-4">
      <p className="eyebrow">{label}</p>
      <p className="mt-1 text-2xl font-medium tabular-nums">{value}</p>
    </div>
  );
}

function NumberField(p: {
  id: string;
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <label htmlFor={p.id} className="label">
        {p.label}
      </label>
      <input
        id={p.id}
        className="input"
        type="number"
        inputMode="numeric"
        min={p.min}
        max={p.max}
        value={p.value}
        onChange={(e) => p.onChange(Number.parseInt(e.target.value, 10) || p.min)}
      />
      {p.hint && <p className="hint">{p.hint}</p>}
    </div>
  );
}
