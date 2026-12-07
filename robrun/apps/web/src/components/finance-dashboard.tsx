'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/client-api';
import { Amount } from './coin';
import { FinanceDisclaimer, NetAmount, PeriodBar, RatioValue, type PeriodKind } from './finance-ui';
import { EntryRow } from './leaderboard-view';
import { ErrorBox, Loading } from './ui/states';
import type { ComponentProps } from 'react';

type Entry = ComponentProps<typeof EntryRow>['e'];
interface Summary {
  earned: string;
  spent: string;
  net: string;
  ratioKind: 'unclassified' | 'infinite' | 'finite';
  ratio: string | null;
  contributionCount: number;
  expenseCount: number;
  profitable: number;
  balanced: number;
  deficit: number;
  unclassified: number;
}
interface Dashboard {
  summary: Summary;
  topContributors: Entry[] | null;
  topProfitability: Entry[] | null;
  period: { kind: string; from: string | null; to: string | null };
}

function Tile({ label, hint, tone = 'border-line', children }: { label: string; hint?: string; tone?: string; children: React.ReactNode }) {
  return (
    <div className={`card border px-4 py-3 ${tone}`}>
      <dt className="text-xs text-dim">{label}</dt>
      <dd className="mt-1 text-xl font-semibold">{children}</dd>
      {hint && <p className="mt-1 text-xs text-dim">{hint}</p>}
    </div>
  );
}

export function FinanceDashboard({ csrfToken }: { csrfToken: string }) {
  const [period, setPeriod] = useState<PeriodKind>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const ready = period !== 'custom' || from !== '' || to !== '';

  const load = useCallback(async () => {
    if (!ready) return;
    const mine = ++seq.current;
    const params = new URLSearchParams({ period });
    if (period === 'custom') {
      if (from) params.set('from', from);
      if (to) params.set('to', to);
    }
    const r = await api<Dashboard>(`/api/finance/dashboard?${params}`, csrfToken);
    if (mine !== seq.current) return;
    if (r.ok) {
      setError(null);
      setData(r.data);
    } else setError(r.message);
  }, [csrfToken, period, from, to, ready]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const s = data?.summary;
  return (
    <div className="space-y-5">
      <div className="card p-4">
        <PeriodBar idPrefix="fd" period={period} from={from} to={to} onPeriod={setPeriod} onFrom={setFrom} onTo={setTo} />
      </div>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {!data && !error && ready && <Loading label="Chargement du bilan…" />}
      {s && (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Bilan financier du clan">
            <Tile
              label="Total rapporté par les membres"
              tone="!border-ok/40"
              hint={`${s.contributionCount.toLocaleString('fr-FR')} contribution(s)`}
            >
              <Amount value={s.earned} strong className="text-ok" />
            </Tile>
            <Tile
              label="Total dépensé pour les membres"
              tone="!border-crimson/40"
              hint={`${s.expenseCount.toLocaleString('fr-FR')} dépense(s)`}
            >
              <Amount value={s.spent} strong className="text-signal" />
            </Tile>
            <Tile label="Bilan financier net" hint="Rapporté − dépensé (transactions saisies)">
              <NetAmount value={s.net} />
            </Tile>
            <Tile label="Ratio global de rentabilité" hint="Rapporté ÷ dépensé">
              <RatioValue kind={s.ratioKind} ratio={s.ratio} />
            </Tile>
          </dl>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Répartition des joueurs">
            <Tile label="Joueurs rentables">
              <span className="text-ok tabular-nums">{s.profitable.toLocaleString('fr-FR')}</span>
            </Tile>
            <Tile label="Joueurs équilibrés">
              <span className="tabular-nums text-gold">{s.balanced.toLocaleString('fr-FR')}</span>
            </Tile>
            <Tile label="Joueurs déficitaires">
              <span className="text-signal tabular-nums">{s.deficit.toLocaleString('fr-FR')}</span>
            </Tile>
            <Tile label="Non classés (aucune transaction)">
              <span className="tabular-nums text-dim">{s.unclassified.toLocaleString('fr-FR')}</span>
            </Tile>
          </dl>
          <FinanceDisclaimer clan />

          {data.topContributors === null ? (
            <p className="text-sm text-dim">Les classements ne sont pas accessibles avec vos permissions.</p>
          ) : (
            <>
              <section aria-labelledby="fd-top">
                <h2 id="fd-top" className="eyebrow">
                  Ceux qui ont le plus rapporté (montant total)
                </h2>
                {data.topContributors.length === 0 ? (
                  <p className="mt-2 text-sm text-dim">Aucun argent rapporté sur cette période.</p>
                ) : (
                  <ol className="mt-3 space-y-2">
                    {data.topContributors.map((e) => (
                      <EntryRow key={e.memberId} e={e} />
                    ))}
                  </ol>
                )}
              </section>
              <section aria-labelledby="fd-rent">
                <h2 id="fd-rent" className="eyebrow">
                  Les plus rentables (rapporté ÷ dépensé)
                </h2>
                {data.topProfitability && data.topProfitability.length > 0 ? (
                  <ol className="mt-3 space-y-2">
                    {data.topProfitability.map((e) => (
                      <EntryRow key={e.memberId} e={e} />
                    ))}
                  </ol>
                ) : (
                  <p className="mt-2 text-sm text-dim">Aucune transaction sur cette période.</p>
                )}
                <p className="mt-3 text-sm">
                  <Link className="underline" href="/classement">
                    Voir le classement complet
                  </Link>
                </p>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
