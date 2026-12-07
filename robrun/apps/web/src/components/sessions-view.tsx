'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SessionListItem, SessionStats, SessionTop } from '@robrun/core';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { Amount } from './coin';
import { NetAmount } from './finance-ui';
import { Icon } from './icons';
import { Empty, ErrorBox, Loading } from './ui/states';

type Detail = SessionListItem & { top: SessionTop[] };

const ROWS: { label: string; get: (s: SessionStats) => string | number | null; kind: 'amount' | 'net' | 'count' }[] = [
  { label: 'Argent rapporté par les membres', get: (s) => s.earned, kind: 'amount' },
  { label: 'Argent dépensé pour les membres', get: (s) => s.spent, kind: 'amount' },
  { label: 'Bilan individuel (rapporté − dépensé)', get: (s) => s.net, kind: 'net' },
  { label: 'Contributions enregistrées', get: (s) => s.contributionCount, kind: 'count' },
  { label: 'Membres contributeurs', get: (s) => s.contributors, kind: 'count' },
  { label: 'Recettes de la banque du clan', get: (s) => s.collectiveIncome, kind: 'amount' },
  { label: 'Dépenses de la banque du clan', get: (s) => s.collectiveExpense, kind: 'amount' },
  { label: 'Solde de la banque en fin de session', get: (s) => s.bankBalance, kind: 'amount' },
];

const cell = (v: string | number | null, kind: 'amount' | 'net' | 'count') =>
  v === null ? (
    <span className="text-dim">Non initialisée</span>
  ) : kind === 'count' ? (
    <span className="tabular-nums">{v}</span>
  ) : kind === 'net' ? (
    <NetAmount value={String(v)} strong={false} />
  ) : (
    <Amount value={String(v)} />
  );

/** Sessions de jeu : la session active, les archives en lecture seule, le détail et la comparaison. Aucun montant n'est modifiable ici. */
export function SessionsView({ csrf }: { csrf: string }) {
  const [sessions, setSessions] = useState<SessionListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ sessions: SessionListItem[] }>('/api/sessions', csrf);
    if (r.ok) {
      setError(null);
      setSessions(r.data.sessions);
    } else setError(r.message);
  }, [csrf]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function open(id: string) {
    setDetailError(null);
    const r = await api<{ session: Detail }>(`/api/sessions/${id}`, csrf);
    if (r.ok) setDetail(r.data.session);
    else setDetailError(r.message);
  }

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!sessions) return <Loading label="Chargement des sessions…" />;
  if (sessions.length === 0) return <Empty>Aucune session de jeu pour le moment.</Empty>;

  const active = sessions.find((s) => s.status === 'ACTIVE');
  const compared = sessions.filter((s) => picked.includes(s.id)).sort((a, b) => a.number - b.number);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 6 ? p : [...p, id]));

  return (
    <div className="space-y-6">
      {active && (
        <section className="card p-4" aria-labelledby="session-active">
          <h2 id="session-active" className="eyebrow">
            Session active
          </h2>
          <p className="mt-1 text-lg font-semibold">{active.name}</p>
          <p className="text-sm text-dim">
            Serveur {active.serverName}
            {active.serverId ? ` (${active.serverId})` : ''} · depuis le {formatDate(active.startedAt)}
          </p>
          <p className="mt-2 text-sm text-dim">
            Toutes les saisies (contributions, dépenses, banque) vont dans cette session. Les sessions précédentes sont conservées en
            lecture seule.
          </p>
        </section>
      )}

      <section aria-labelledby="session-list" className="space-y-3">
        <h2 id="session-list" className="eyebrow">
          Toutes les sessions
        </h2>
        <p className="text-sm text-dim">Cochez deux à six sessions pour comparer leurs performances.</p>
        <ul className="space-y-2">
          {sessions.map((s) => (
            <li key={s.id} className="card flex flex-wrap items-center gap-3 p-3">
              <input type="checkbox" aria-label={`Comparer ${s.name}`} checked={picked.includes(s.id)} onChange={() => toggle(s.id)} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {s.name}{' '}
                  <span
                    className={`ml-1 rounded-full border px-2 py-0.5 text-xs ${s.status === 'ACTIVE' ? 'border-ok/40 text-ok' : 'border-line text-dim'}`}
                  >
                    {s.status === 'ACTIVE' ? 'Active' : 'Archivée'}
                  </span>
                </p>
                <p className="text-xs text-dim">
                  {s.serverName} · {formatDate(s.startedAt)}
                  {s.endedAt ? ` → ${formatDate(s.endedAt)}` : ''}
                </p>
              </div>
              <div className="text-sm">
                <NetAmount value={s.stats.net} strong={false} />
              </div>
              <button type="button" className="btn !py-1.5" onClick={() => void open(s.id)}>
                <Icon name="info" className="size-4" /> Détail
              </button>
            </li>
          ))}
        </ul>
      </section>

      {detailError && <ErrorBox message={detailError} />}
      {detail && (
        <section className="card space-y-3 p-4" aria-labelledby="session-detail">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="session-detail" className="text-lg font-semibold">
                {detail.name}
              </h2>
              <p className="text-sm text-dim">
                {detail.status === 'ARCHIVED'
                  ? `Archive en lecture seule — clôturée le ${formatDate(detail.endedAt)}${detail.closedBy ? ` par ${detail.closedBy}` : ''}. Les chiffres ci-dessous sont ceux figés à la clôture.`
                  : 'Session en cours : chiffres calculés en direct.'}
              </p>
            </div>
            <button type="button" className="btn !py-1.5" onClick={() => setDetail(null)}>
              Fermer
            </button>
          </div>
          <dl className="grid gap-2 sm:grid-cols-2">
            {ROWS.map((r) => (
              <div key={r.label} className="rounded-lg border border-line bg-panel-2 px-3 py-2">
                <dt className="text-xs text-dim">{r.label}</dt>
                <dd>{cell(r.get(detail.stats), r.kind)}</dd>
              </div>
            ))}
          </dl>
          {detail.stats.voidedCount > 0 && (
            <p className="text-xs text-dim">
              {detail.stats.voidedCount} écriture(s) annulée(s) conservée(s) dans l’historique, non comptées.
            </p>
          )}
          {detail.top.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold">Meilleurs contributeurs de la session</h3>
              <ol className="mt-2 space-y-1 text-sm">
                {detail.top.map((t, i) => (
                  <li key={t.discordId} className="flex items-center justify-between rounded-lg border border-line bg-panel-2 px-3 py-1.5">
                    <span>
                      {i + 1}. {t.name}
                    </span>
                    <Amount value={t.earned} />
                  </li>
                ))}
              </ol>
            </div>
          )}
        </section>
      )}

      {compared.length >= 2 && (
        <section className="card overflow-x-auto p-4" aria-labelledby="session-compare">
          <h2 id="session-compare" className="mb-3 text-lg font-semibold">
            Comparaison des sessions
          </h2>
          <table className="w-full min-w-[32rem] text-sm">
            <thead>
              <tr className="text-left text-xs text-dim">
                <th className="py-1 pr-3 font-normal">Indicateur</th>
                {compared.map((s) => (
                  <th key={s.id} className="py-1 pr-3 font-normal">
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.label} className="border-t border-line">
                  <th scope="row" className="py-2 pr-3 text-left font-normal text-dim">
                    {r.label}
                  </th>
                  {compared.map((s) => (
                    <td key={s.id} className="py-2 pr-3">
                      {cell(r.get(s.stats), r.kind)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
