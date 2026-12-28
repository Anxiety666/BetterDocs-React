'use client';

import { DiscordLinkStatus, type DiscordLinkState } from './ui/discord-link-status';
import { GameIcon } from '@/components/ui/game-icon';
import { NOTIF_ICON } from '@/lib/premium-art';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { useFeedback } from './feedback';
import { ErrorBox, Loading } from './ui/states';

interface Channel {
  id: string;
  name: string;
  botCanPost: boolean;
  missing: string[];
  publicToEveryone: boolean;
  /** Réservé aux rôles qui ont le droit de consulter ces montants (sinon le bot refuse d'y publier). */
  restricted: { ADDITIONS: boolean; WITHDRAWALS: boolean };
}
interface ChannelSetting {
  enabled: boolean;
  channelId: string | null;
}
interface Settings {
  additions: ChannelSetting;
  withdrawals: ChannelSetting;
  includeReason: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
}
interface Snapshot {
  canManage: boolean;
  settings: Settings;
  available: boolean;
  discord: DiscordLinkState;
  channels: Channel[];
  botRequirements: string[];
}
interface QueueItem {
  id: string;
  createdAt: string;
  sourceType: string;
  eventKind: string;
  channelKind: string;
  status: 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED';
  attempts: number;
  error: { code: string; label: string } | null;
  sentAt: string | null;
  reference: string;
}
interface Queue {
  items: QueueItem[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<QueueItem['status'], number>;
}

const STATUS: Record<QueueItem['status'], string> = { PENDING: 'En attente', SENT: 'Envoyée', FAILED: 'En échec', SKIPPED: 'Ignorée' };
const EVENT: Record<string, string> = { CREATED: 'Opération', CORRECTED: 'Correction', CANCELLED: 'Annulation' };
const KIND = { additions: 'Ajouts', withdrawals: 'Retraits' } as const;

function ChannelSelect({
  id,
  label,
  help,
  value,
  channels,
  disabled,
  kind,
  onChange,
}: {
  id: string;
  label: string;
  help: string;
  value: string;
  channels: Channel[];
  disabled: boolean;
  kind: 'ADDITIONS' | 'WITHDRAWALS';
  onChange: (v: string) => void;
}) {
  const selected = channels.find((c) => c.id === value);
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <select id={id} className="input" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">Aucun salon</option>
        {channels.map((c) => (
          <option key={c.id} value={c.id} disabled={!c.botCanPost || !c.restricted[kind]}>
            #{c.name}
            {!c.botCanPost ? ' — droits du bot manquants' : !c.restricted[kind] ? ' — visible par des membres non autorisés' : ''}
          </option>
        ))}
      </select>
      <p className="hint">{help}</p>
      {selected && !selected.restricted[kind] && (
        <p className="hint !text-gold" role="alert">
          Ce salon est visible par des membres qui n’ont pas le droit de consulter ces montants : le bot n’y publiera rien.
        </p>
      )}
    </div>
  );
}

/**
 * Notifications financières Discord : un salon pour les ajouts, un pour les retraits, choisis par NOM. Désactivées tant qu'elles ne sont pas
 * configurées. Le bot n'a besoin que de trois droits DANS CES SALONS. Un échec d'envoi n'affecte jamais l'opération financière.
 */
export function FinancialNotificationsAdmin({ csrfToken }: { csrfToken: string }) {
  const fb = useFeedback();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [queue, setQueue] = useState<Queue | null>(null);
  const [filter, setFilter] = useState<'' | QueueItem['status']>('');
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    const r = await api<Snapshot>('/api/admin/financial-notifications', csrfToken);
    if (r.ok) {
      setError(null);
      setSnap(r.data);
      setDraft(r.data.settings);
    } else setError(r.message);
  }, [csrfToken]);
  const loadQueue = useCallback(async () => {
    const r = await api<Queue>(`/api/admin/financial-notifications/queue?page=${page}${filter ? `&status=${filter}` : ''}`, csrfToken);
    if (r.ok) setQueue(r.data);
  }, [csrfToken, filter, page]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadQueue();
  }, [loadQueue]);

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!snap || !draft) return <Loading />;
  const can = snap.canManage;
  const dirty = JSON.stringify(draft) !== JSON.stringify(snap.settings);
  const set = (k: 'additions' | 'withdrawals', patch: Partial<ChannelSetting>) => {
    const next = { ...draft[k], ...patch };
    if (!next.channelId) next.enabled = false;
    setDraft({ ...draft, [k]: next });
  };

  async function save() {
    if (!draft) return;
    setBusy(true);
    const r = await api('/api/admin/financial-notifications', csrfToken, {
      method: 'PUT',
      json: { additions: draft.additions, withdrawals: draft.withdrawals, includeReason: draft.includeReason },
    });
    setBusy(false);
    if (r.ok) fb.success('Notifications financières enregistrées.');
    else fb.error(r.message);
    void load();
  }
  async function test(channelKind: 'ADDITIONS' | 'WITHDRAWALS') {
    setBusy(true);
    const r = await api('/api/admin/financial-notifications/test', csrfToken, { method: 'POST', json: { channelKind } });
    setBusy(false);
    if (r.ok) fb.success('Message de test envoyé.');
    else fb.error(r.message);
  }
  async function retry(id?: string) {
    setBusy(true);
    const r = await api<{ retried: number }>('/api/admin/financial-notifications/retry', csrfToken, {
      method: 'POST',
      json: id ? { id } : {},
    });
    setBusy(false);
    if (r.ok) fb.success(r.data.retried > 0 ? `${r.data.retried} envoi(s) relancé(s).` : 'Aucun envoi à relancer.');
    else fb.error(r.message);
    void loadQueue();
  }

  const pages = queue ? Math.max(1, Math.ceil(queue.total / queue.pageSize)) : 1;
  return (
    <section id="notifications-financieres" className="card space-y-5 p-6" aria-labelledby="fin-notif-titre">
      <div>
        <h2 id="fin-notif-titre" className="flex items-center gap-2 text-lg font-display font-medium">
          <GameIcon id={NOTIF_ICON.bell} size={32} />
          Notifications financières Discord
        </h2>
        <p className="mt-1 text-sm text-dim">
          Chaque opération validée (site ou commande Discord) peut être annoncée dans un salon : vert pour un ajout, rouge pour un retrait,
          orange pour une correction ou une annulation. Désactivé tant que rien n’est choisi. Le bot doit avoir dans ces salons :{' '}
          {snap.botRequirements.join(', ')}. Une panne de Discord n’annule jamais une opération : l’envoi est réessayé plus tard.
        </p>
      </div>
      {!snap.available && <DiscordLinkStatus state={snap.discord} onRetry={() => void load()} />}

      {(['additions', 'withdrawals'] as const).map((k) => (
        <div key={k} className="space-y-2 rounded-lg border border-line p-4">
          <ChannelSelect
            id={`fin-${k}`}
            label={`Salon des ${KIND[k].toLowerCase()}`}
            help={
              k === 'additions'
                ? 'Argent rapporté par un joueur et recettes de la banque.'
                : 'Dépenses pour un joueur et dépenses de la banque.'
            }
            value={draft[k].channelId ?? ''}
            channels={snap.channels}
            disabled={!can || busy}
            kind={k === 'additions' ? 'ADDITIONS' : 'WITHDRAWALS'}
            onChange={(v) => set(k, { channelId: v || null })}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft[k].enabled}
              disabled={!can || busy || !draft[k].channelId}
              onChange={(e) => set(k, { enabled: e.target.checked })}
            />
            Publier les {KIND[k].toLowerCase()} validés
          </label>
          {can && snap.settings[k].channelId && !dirty && (
            <button
              type="button"
              className="btn !py-1"
              disabled={busy}
              onClick={() => void test(k === 'additions' ? 'ADDITIONS' : 'WITHDRAWALS')}
            >
              Envoyer un message de test
            </button>
          )}
        </div>
      ))}

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={draft.includeReason}
          disabled={!can || busy}
          onChange={(e) => setDraft({ ...draft, includeReason: e.target.checked })}
        />
        <span>
          Afficher le motif ou le commentaire dans le message
          <span className="hint block">Désactivé par défaut : un motif peut contenir des informations personnelles.</span>
        </span>
      </label>

      {can && (
        <div className="flex items-center justify-end gap-3">
          {dirty && <span className="hint">Modifications non enregistrées — enregistrez avant d’envoyer un test.</span>}
          <button type="button" className="btn btn-primary" disabled={busy || !dirty} onClick={() => void save()}>
            {busy ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      )}

      <div className="space-y-3 border-t border-line pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="eyebrow">File d’envoi</h3>
          <div className="flex items-center gap-2">
            <select
              aria-label="Filtrer par état"
              className="input !w-auto"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value as '' | QueueItem['status']);
                setPage(1);
              }}
            >
              <option value="">Tous les états</option>
              {(Object.keys(STATUS) as QueueItem['status'][]).map((s) => (
                <option key={s} value={s}>
                  {STATUS[s]}
                  {queue ? ` (${queue.counts[s]})` : ''}
                </option>
              ))}
            </select>
            {can && queue && queue.counts.FAILED > 0 && (
              <button type="button" className="btn !py-1" disabled={busy} onClick={() => void retry()}>
                Relancer les {queue.counts.FAILED} échecs
              </button>
            )}
          </div>
        </div>
        {!queue ? (
          <Loading />
        ) : queue.items.length === 0 ? (
          <p className="text-sm text-dim">Aucune notification pour ce filtre.</p>
        ) : (
          <ul className="space-y-1.5">
            {queue.items.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line px-3 py-2 text-sm">
                <span className="font-medium">{EVENT[i.eventKind] ?? i.eventKind}</span>
                <span className="text-dim">{i.channelKind === 'ADDITIONS' ? 'Ajouts' : 'Retraits'}</span>
                <span className="font-mono text-xs text-dim">{i.reference}</span>
                <span className={i.status === 'FAILED' ? 'text-signal' : i.status === 'SENT' ? 'text-fg' : 'text-dim'}>
                  {STATUS[i.status]}
                </span>
                {i.error && <span className="text-signal">{i.error.label}</span>}
                <span className="ml-auto text-xs text-dim">{formatDate(i.sentAt ?? i.createdAt)}</span>
                {can && i.status === 'FAILED' && (
                  <button type="button" className="btn !py-0.5" disabled={busy} onClick={() => void retry(i.id)}>
                    Relancer
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-center gap-3 text-sm">
            <button className="btn !py-1" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Précédent
            </button>
            <span>
              Page {page} / {pages}
            </span>
            <button className="btn !py-1" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Suivant
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
