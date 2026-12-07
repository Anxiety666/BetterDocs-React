'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { Amount } from './coin';
import { FinanceDisclaimer, NetAmount, PeriodBar, RatioValue, StatusBadge, type Figures, type PeriodKind } from './finance-ui';
import { Icon } from './icons';
import { Empty, ErrorBox, Loading } from './ui/states';

interface Entry extends Figures {
  rank: number;
  memberId: string;
  displayName: string;
  username: string;
  robPseudo: string | null;
  avatarUrl: string;
  inGuild: boolean;
  lastTransactionAt: string | null;
}
interface Unclassified {
  memberId: string;
  displayName: string;
  username: string;
  avatarUrl: string;
  robPseudo: string | null;
}
interface Board {
  sort: string;
  entries: Entry[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  unclassified: { total: number; entries: Unclassified[] };
  period: { kind: string; from: string | null; to: string | null };
}

const SORTS = [
  ['ratio', 'Rentabilité (ratio, puis bénéfice net)'],
  ['net', 'Bénéfice net'],
  ['earned', 'Argent rapporté'],
  ['spent', 'Argent dépensé'],
  ['count', 'Nombre de contributions'],
] as const;
type Sort = (typeof SORTS)[number][0];

function Avatar({ src, size = 40 }: { src: string; size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      className="shrink-0 rounded-full bg-panel-2 object-cover ring-1 ring-line"
      style={{ width: size, height: size }}
    />
  );
}

const MEDAL: Record<number, string> = { 1: 'text-gold', 2: 'text-[#c4c7d0]', 3: 'text-[#c98a5a]' };

export function RankBadge({ rank }: { rank: number }) {
  return (
    <span
      className={`inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-line bg-panel-2 text-sm font-semibold tabular-nums ${MEDAL[rank] ?? 'text-dim'}`}
    >
      {rank <= 3 ? <Icon name="trophy" className="size-4" /> : null}
      <span className={rank <= 3 ? 'sr-only' : ''}>{rank}</span>
      {rank <= 3 && <span className="sr-only">e</span>}
    </span>
  );
}

/** Ligne de classement : rang, identité, quatre chiffres clés. Réutilisée par le tableau de bord financier. */
export function EntryRow({ e }: { e: Entry }) {
  return (
    <li className="card overflow-hidden p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-3">
        <RankBadge rank={e.rank} />
        <Avatar src={e.avatarUrl} />
        <div className="min-w-0 flex-1 basis-40">
          <p className="truncate font-semibold">
            {e.displayName}
            {!e.inGuild && <span className="ml-2 text-xs font-normal text-dim">(parti du serveur)</span>}
          </p>
          <p className="truncate text-xs text-dim">
            @{e.username}
            {e.robPseudo ? ` · ${e.robPseudo}` : ''}
          </p>
        </div>
        <StatusBadge status={e.status} />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-dim">Rapporté</dt>
          <dd>
            <Amount value={e.earned} strong className="text-ok" />
            <span className="ml-1 text-xs text-dim">({e.contributionCount.toLocaleString('fr-FR')})</span>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-dim">Dépensé</dt>
          <dd>
            <Amount value={e.spent} strong className="text-signal" />
            <span className="ml-1 text-xs text-dim">({e.expenseCount.toLocaleString('fr-FR')})</span>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-dim">Bénéfice net</dt>
          <dd>
            <NetAmount value={e.net} />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-dim">Ratio</dt>
          <dd className="font-semibold">
            <RatioValue kind={e.ratioKind} ratio={e.ratio} />
          </dd>
        </div>
      </dl>
    </li>
  );
}

export function LeaderboardView({ csrfToken, canOpenMembers }: { csrfToken: string; canOpenMembers: boolean }) {
  const [period, setPeriod] = useState<PeriodKind>('all');
  const [sort, setSort] = useState<Sort>('ratio');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  const customReady = period !== 'custom' || from !== '' || to !== '';
  const load = useCallback(async () => {
    if (!customReady) {
      setLoading(false);
      return;
    }
    const mine = ++seq.current;
    setLoading(true);
    const params = new URLSearchParams({ period, sort, page: String(page), pageSize: '25' });
    if (period === 'custom') {
      if (from) params.set('from', from);
      if (to) params.set('to', to);
    }
    if (debounced) params.set('q', debounced);
    const r = await api<Board>(`/api/finance/leaderboard?${params}`, csrfToken);
    if (mine !== seq.current) return;
    setLoading(false);
    if (r.ok) {
      setError(null);
      setData(r.data);
    } else setError(r.message);
  }, [csrfToken, period, sort, from, to, debounced, page, customReady]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="card space-y-4 p-4">
        <PeriodBar
          idPrefix="lb"
          period={period}
          from={from}
          to={to}
          onPeriod={(p) => (setPeriod(p), setPage(1))}
          onFrom={(v) => (setFrom(v), setPage(1))}
          onTo={(v) => (setTo(v), setPage(1))}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="lb-sort" className="label">
              Classer par
            </label>
            <select id="lb-sort" className="input" value={sort} onChange={(e) => (setSort(e.target.value as Sort), setPage(1))}>
              {SORTS.map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="lb-q" className="label">
              Rechercher un membre
            </label>
            <div className="relative">
              <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dim" />
              <input
                id="lb-q"
                type="search"
                className="input !pl-9"
                placeholder="Pseudo Discord, nom affiché, pseudo ROB RUN"
                maxLength={64}
                value={q}
                onChange={(e) => (setQ(e.target.value), setPage(1))}
                autoComplete="off"
              />
            </div>
          </div>
        </div>
        <p className="hint">Le rang affiché est le rang réel dans le classement, même quand la recherche filtre la liste.</p>
      </div>

      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {!data && !error && customReady && <Loading label="Chargement du classement…" />}

      {data && (
        <section aria-busy={loading} aria-label="Classement">
          {data.period.from || data.period.to ? (
            <p className="mb-2 text-xs text-dim">
              Période : {data.period.from ? `du ${formatDate(data.period.from)}` : 'depuis le début'}{' '}
              {data.period.to ? `jusqu’au ${formatDate(data.period.to)} (exclu)` : '— sans fin'} (heure de Paris). Elle s’applique aux
              contributions comme aux dépenses.
            </p>
          ) : null}

          {data.entries.length === 0 ? (
            <Empty>Aucune transaction ne correspond à ces critères.</Empty>
          ) : (
            <ol className="space-y-2" aria-label="Joueurs classés">
              {data.entries.map((e) => (
                <EntryRow key={e.memberId} e={e} />
              ))}
            </ol>
          )}

          <nav aria-label="Pagination" className="mt-4 flex items-center justify-between gap-3">
            <button type="button" className="btn" disabled={data.page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <Icon name="chevronLeft" className="size-4" /> Précédent
            </button>
            <p className="text-sm text-dim">
              Page {data.page} / {data.pageCount} · {data.total.toLocaleString('fr-FR')} joueur{data.total > 1 ? 's' : ''} classé
              {data.total > 1 ? 's' : ''}
            </p>
            <button type="button" className="btn" disabled={data.page >= data.pageCount || loading} onClick={() => setPage((p) => p + 1)}>
              Suivant <Icon name="chevronRight" className="size-4" />
            </button>
          </nav>

          {data.unclassified.total > 0 && (
            <section aria-labelledby="lb-nc" className="mt-6">
              <h2 id="lb-nc" className="eyebrow">
                Non classés ({data.unclassified.total.toLocaleString('fr-FR')})
              </h2>
              <p className="mt-1 text-sm text-dim">
                Aucune transaction sur cette période : ces joueurs ne figurent pas dans le classement.
              </p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {data.unclassified.entries.map((u) => (
                  <li
                    key={u.memberId}
                    className="flex items-center gap-2 rounded-full border border-line bg-panel-2 py-1 pl-1 pr-3 text-sm"
                  >
                    <Avatar src={u.avatarUrl} size={24} />
                    {u.displayName}
                  </li>
                ))}
              </ul>
              {data.unclassified.total > data.unclassified.entries.length && (
                <p className="mt-2 text-xs text-dim">
                  … et {(data.unclassified.total - data.unclassified.entries.length).toLocaleString('fr-FR')} autres (affinez avec la
                  recherche).
                </p>
              )}
            </section>
          )}
        </section>
      )}

      <FinanceDisclaimer />
      {canOpenMembers && <p className="text-xs text-dim">Ouvrez la page Membres pour consulter la fiche financière d’un joueur.</p>}
    </div>
  );
}
