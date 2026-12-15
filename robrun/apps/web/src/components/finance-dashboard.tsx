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

/** Part (en points de base) de `a` dans `a + b`, en BigInt : jamais de calcul d'argent en nombre flottant. */
function shareBp(a: string, b: string): number | null {
  try {
    const x = BigInt(a);
    const y = BigInt(b);
    return x + y === 0n ? null : Number((x * 10000n) / (x + y));
  } catch {
    return null;
  }
}

function Seg({ parts }: { parts: { label: string; n: number; cls: string }[] }) {
  const total = parts.reduce((t, p) => t + p.n, 0);
  return (
    <div className="space-y-3">
      <div
        className="flex h-3 overflow-hidden rounded-full bg-white/10"
        role="img"
        aria-label={parts.map((p) => `${p.label} : ${p.n}`).join(', ')}
      >
        {total > 0 &&
          parts.filter((p) => p.n > 0).map((p) => <span key={p.label} className={p.cls} style={{ width: `${(p.n / total) * 100}%` }} />)}
      </div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-dim">
              <span className={`size-2 rounded-full ${p.cls}`} aria-hidden="true" />
              {p.label}
            </span>
            <span className="tabular-nums">{p.n.toLocaleString('fr-FR')}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FinanceDashboard({ csrfToken, canBank = false }: { csrfToken: string; canBank?: boolean }) {
  const [period, setPeriod] = useState<PeriodKind>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [board, setBoard] = useState<'top' | 'rent'>('top');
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
  const bp = s ? shareBp(s.earned, s.spent) : null;
  const list = board === 'top' ? data?.topContributors : data?.topProfitability;
  return (
    <div className="space-y-6">
      <div className="card p-3 sm:p-4">
        <PeriodBar idPrefix="fd" period={period} from={from} to={to} onPeriod={setPeriod} onFrom={setFrom} onTo={setTo} />
      </div>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {!data && !error && ready && <Loading label="Chargement du bilan…" />}
      {s && (
        <>
          {/* 1. La situation : bilan net en grand, entrées et sorties en regard. */}
          <section
            aria-labelledby="fd-situation"
            className="card grid gap-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center"
          >
            <div>
              <h2 id="fd-situation" className="text-sm text-dim">
                Bilan financier net · rapporté − dépensé
              </h2>
              <p className="display mt-1 text-4xl sm:text-5xl">
                <NetAmount value={s.net} />
              </p>
              <p className="mt-2 text-sm text-dim">
                Ratio global de rentabilité : <RatioValue kind={s.ratioKind} ratio={s.ratio} /> (rapporté ÷ dépensé)
              </p>
            </div>
            <div className="space-y-3">
              <dl className="space-y-3">
                <div>
                  <dt className="flex items-baseline justify-between text-sm text-dim">
                    <span>Rapporté par les membres</span>
                    <span className="text-xs">{s.contributionCount.toLocaleString('fr-FR')} contribution(s)</span>
                  </dt>
                  <dd className="text-xl">
                    <Amount value={s.earned} strong className="text-ok" />
                  </dd>
                </div>
                <div>
                  <dt className="flex items-baseline justify-between text-sm text-dim">
                    <span>Dépensé pour les membres</span>
                    <span className="text-xs">{s.expenseCount.toLocaleString('fr-FR')} dépense(s)</span>
                  </dt>
                  <dd className="text-xl">
                    <Amount value={s.spent} strong className="text-signal" />
                  </dd>
                </div>
              </dl>
              {bp !== null && (
                <div
                  className="h-2 overflow-hidden rounded-full bg-signal/60"
                  role="img"
                  aria-label={`${Math.round(bp / 100)} % des flux sont des entrées`}
                >
                  <div className="h-2 bg-ok" style={{ width: `${bp / 100}%` }} />
                </div>
              )}
            </div>
          </section>

          {/* 2. Contributions individuelles ≠ caisse du clan : dit clairement, avec la suite logique. */}
          <aside
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--u-soft)] px-5 py-4 text-sm"
            aria-label="À ne pas confondre"
          >
            <p className="min-w-0 max-w-2xl">
              <strong className="font-medium">Ce bilan n’est pas la caisse du clan.</strong> Il additionne ce que les joueurs ont rapporté
              et ce qui a été dépensé pour eux, d’après les transactions saisies sur le site. L’argent détenu par le clan se lit dans la
              banque.
            </p>
            <div className="flex flex-wrap gap-2">
              {canBank && (
                <Link href="/banque" className="btn !min-h-11">
                  Voir la banque du clan
                </Link>
              )}
              <Link href="/classement" className="btn !min-h-11">
                Contributions par joueur
              </Link>
            </div>
          </aside>

          {/* 3. Les joueurs : répartition + classements. */}
          <div className="grid gap-5 lg:grid-cols-12">
            <section className="card p-5 lg:col-span-4" aria-labelledby="fd-rep">
              <h2 id="fd-rep" className="sec-title mb-4">
                Répartition des joueurs
              </h2>
              <Seg
                parts={[
                  { label: 'Rentables', n: s.profitable, cls: 'bg-ok' },
                  { label: 'Équilibrés', n: s.balanced, cls: 'bg-gold' },
                  { label: 'Déficitaires', n: s.deficit, cls: 'bg-signal' },
                  { label: 'Non classés', n: s.unclassified, cls: 'bg-white/30' },
                ]}
              />
              <p className="hint mt-3">« Non classés » : aucune transaction sur la période.</p>
            </section>
            <section className="card p-5 lg:col-span-8" aria-labelledby="fd-top">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 id="fd-top" className="sec-title">
                  Classements
                </h2>
                {data.topContributors !== null && (
                  <div className="flex gap-2" role="group" aria-label="Choisir le classement">
                    <button
                      type="button"
                      aria-pressed={board === 'top'}
                      className={`btn !min-h-11 ${board === 'top' ? 'btn-primary' : ''}`}
                      onClick={() => setBoard('top')}
                    >
                      Plus rapporté
                    </button>
                    <button
                      type="button"
                      aria-pressed={board === 'rent'}
                      className={`btn !min-h-11 ${board === 'rent' ? 'btn-primary' : ''}`}
                      onClick={() => setBoard('rent')}
                    >
                      Plus rentables
                    </button>
                  </div>
                )}
              </div>
              {data.topContributors === null ? (
                <p className="text-sm text-dim">Les classements ne sont pas accessibles avec vos permissions.</p>
              ) : !list || list.length === 0 ? (
                <p className="text-sm text-dim">
                  {board === 'top' ? 'Aucun argent rapporté sur cette période.' : 'Aucune transaction sur cette période.'}
                </p>
              ) : (
                <>
                  <ol className="space-y-2">
                    {list.map((e) => (
                      <EntryRow key={e.memberId} e={e} />
                    ))}
                  </ol>
                  <p className="mt-3 text-sm">
                    <Link className="underline underline-offset-4" href="/classement">
                      Voir le classement complet
                    </Link>
                  </p>
                </>
              )}
            </section>
          </div>
          <FinanceDisclaimer clan />
        </>
      )}
    </div>
  );
}
