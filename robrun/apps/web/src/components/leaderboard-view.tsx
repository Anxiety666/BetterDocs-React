'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { formatAmount } from '@/lib/money';
import { Amount } from './coin';
import { Icon } from './icons';
import { Empty, ErrorBox, Loading } from './ui/states';

interface Entry {
  rank: number;
  memberId: string;
  displayName: string;
  username: string;
  robPseudo: string | null;
  avatarUrl: string;
  inGuild: boolean;
  total: string;
  count: number;
  lastContributionAt: string | null;
}
interface Board {
  entries: Entry[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  summary: { total: string; contributors: number; count: number };
  period: { kind: string; from: string | null; to: string | null };
}

const PERIODS = [
  ['all', 'Général'],
  ['week', 'Cette semaine'],
  ['month', 'Ce mois-ci'],
  ['custom', 'Période libre'],
] as const;
type PeriodKind = (typeof PERIODS)[number][0];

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

function RankBadge({ rank }: { rank: number }) {
  return (
    <span
      className={`inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-line bg-panel-2 text-sm font-black tabular-nums ${MEDAL[rank] ?? 'text-dim'}`}
    >
      {rank <= 3 ? <Icon name="trophy" className="size-4" /> : null}
      <span className={rank <= 3 ? 'sr-only' : ''}>{rank}</span>
      {rank <= 3 && <span className="sr-only">e</span>}
    </span>
  );
}

export function LeaderboardView({ csrfToken, canOpenMembers }: { csrfToken: string; canOpenMembers: boolean }) {
  const [period, setPeriod] = useState<PeriodKind>('all');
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
    const params = new URLSearchParams({ period, page: String(page), pageSize: '25' });
    if (period === 'custom') {
      if (from) params.set('from', from);
      if (to) params.set('to', to);
    }
    if (debounced) params.set('q', debounced);
    const r = await api<Board>(`/api/contributions/leaderboard?${params}`, csrfToken);
    if (mine !== seq.current) return;
    setLoading(false);
    if (r.ok) {
      setError(null);
      setData(r.data);
    } else setError(r.message);
  }, [csrfToken, period, from, to, debounced, page, customReady]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const choose = (p: PeriodKind) => {
    setPeriod(p);
    setPage(1);
  };
  const max =
    data?.entries.reduce((m, e) => (e.total.length > m.length || (e.total.length === m.length && e.total > m) ? e.total : m), '0') ?? '0';
  // Largeur de la barre : calcul sur les entiers (BigInt), sans passer par un flottant pour le montant lui-même.
  const pct = (total: string) => (max === '0' ? 0 : Number((BigInt(total) * 1000n) / BigInt(max)) / 10);

  return (
    <div className="space-y-5">
      <div className="card space-y-4 p-4">
        <div role="group" aria-label="Période" className="flex flex-wrap gap-2">
          {PERIODS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              className={`btn ${period === k ? '!border-crimson/60 !bg-crimson/15' : ''}`}
              aria-pressed={period === k}
              onClick={() => choose(k)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          {period === 'custom' && (
            <>
              <div>
                <label htmlFor="lb-from" className="label">
                  Du
                </label>
                <input id="lb-from" type="date" className="input" value={from} onChange={(e) => (setFrom(e.target.value), setPage(1))} />
              </div>
              <div>
                <label htmlFor="lb-to" className="label">
                  Au (inclus)
                </label>
                <input id="lb-to" type="date" className="input" value={to} onChange={(e) => (setTo(e.target.value), setPage(1))} />
              </div>
            </>
          )}
          <div className={period === 'custom' ? 'sm:col-span-2' : 'sm:col-span-4'}>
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
            <p className="hint">Le rang affiché est le rang réel dans le classement, même quand la recherche filtre la liste.</p>
          </div>
        </div>
        {!customReady && <p className="text-sm text-dim">Indiquez au moins une date de début ou de fin.</p>}
      </div>

      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {!data && !error && customReady && <Loading label="Chargement du classement…" />}

      {data && (
        <section aria-busy={loading} aria-label="Classement">
          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="card px-4 py-3">
              <dt className="text-xs text-dim">Total donné sur la période</dt>
              <dd className="mt-1 text-xl font-bold">
                <Amount value={data.summary.total} strong />
              </dd>
            </div>
            <div className="card px-4 py-3">
              <dt className="text-xs text-dim">Nombre de dons</dt>
              <dd className="mt-1 text-xl font-bold tabular-nums">{data.summary.count.toLocaleString('fr-FR')}</dd>
            </div>
            <div className="card px-4 py-3">
              <dt className="text-xs text-dim">Contributeurs</dt>
              <dd className="mt-1 text-xl font-bold tabular-nums">{data.summary.contributors.toLocaleString('fr-FR')}</dd>
            </div>
          </dl>
          {data.period.from || data.period.to ? (
            <p className="mt-2 text-xs text-dim">
              Période : {data.period.from ? `du ${formatDate(data.period.from)}` : 'depuis le début'}{' '}
              {data.period.to ? `jusqu’au ${formatDate(data.period.to)} (exclu)` : '— sans fin'} (heure de Paris).
            </p>
          ) : null}

          {data.entries.length === 0 ? (
            <div className="mt-4">
              <Empty>Aucune contribution ne correspond à ces critères.</Empty>
            </div>
          ) : (
            <ol className="mt-4 space-y-2" aria-label="Membres classés par total donné">
              {data.entries.map((e) => (
                <li key={e.memberId} className="card overflow-hidden p-3 sm:p-4">
                  <div className="flex items-center gap-3">
                    <RankBadge rank={e.rank} />
                    <Avatar src={e.avatarUrl} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">
                        {e.displayName}
                        {!e.inGuild && <span className="ml-2 text-xs font-normal text-dim">(parti du serveur)</span>}
                      </p>
                      <p className="truncate text-xs text-dim">
                        @{e.username}
                        {e.robPseudo ? ` · ${e.robPseudo}` : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-base font-bold sm:text-lg">
                        <Amount value={e.total} strong />
                      </p>
                      <p className="text-xs text-dim">
                        {e.count.toLocaleString('fr-FR')} don{e.count > 1 ? 's' : ''}
                      </p>
                    </div>
                  </div>
                  <div
                    className="mt-3 h-1.5 overflow-hidden rounded-full bg-panel-2"
                    role="img"
                    aria-label={`${formatAmount(e.total)} sur ${formatAmount(max)} pour le premier`}
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-crimson to-gold"
                      style={{ width: `${Math.max(2, pct(e.total))}%` }}
                    />
                  </div>
                </li>
              ))}
            </ol>
          )}

          <nav aria-label="Pagination" className="mt-4 flex items-center justify-between gap-3">
            <button type="button" className="btn" disabled={data.page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <Icon name="chevronLeft" className="size-4" /> Précédent
            </button>
            <p className="text-sm text-dim">
              Page {data.page} / {data.pageCount} · {data.total.toLocaleString('fr-FR')} membre{data.total > 1 ? 's' : ''}
            </p>
            <button type="button" className="btn" disabled={data.page >= data.pageCount || loading} onClick={() => setPage((p) => p + 1)}>
              Suivant <Icon name="chevronRight" className="size-4" />
            </button>
          </nav>
        </section>
      )}

      <aside className="flex gap-3 rounded-lg border border-line bg-panel-2/60 p-4 text-sm text-dim">
        <Icon name="info" className="mt-0.5 size-4 shrink-0 text-gold" />
        <p>
          Ce classement ne reflète que les dons en monnaie virtuelle saisis par les capitaines. Il ne mesure ni l&apos;activité, ni
          l&apos;entraide, ni l&apos;engagement d&apos;un joueur : un membre qui donne peu peut être très précieux au clan.
          {canOpenMembers ? ' Ouvrez la page Membres pour consulter la fiche d’un joueur.' : ''}
        </p>
      </aside>
    </div>
  );
}
