import type { CategoryShare, SeriesPoint } from '@robrun/core';
import { formatAmount, formatAmountText } from '@/lib/money';

/**
 * Graphiques de la banque : SVG réels dessinés à partir des données du serveur (aucune donnée fictive, aucune bibliothèque).
 * Les montants sont des chaînes d'entiers : la géométrie utilise BigInt pour les bornes et ne convertit en nombre qu'au dernier
 * moment, pour des pixels ; les libellés restent exacts (jamais d'arrondi à l'affichage d'un montant).
 */

const W = 640;
const H = 230;
const PAD = { l: 8, r: 8, t: 12, b: 26 };

const big = (s: string): bigint => BigInt(s);
const signed = (v: bigint): string => `${v < 0n ? '−' : ''}${formatAmount((v < 0n ? -v : v).toString())}`;
const dayMs = (d: string) => Date.parse(`${d}T12:00:00Z`);
const dayLabel = (d: string) => new Date(dayMs(d)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const stepLabel = (g: 'day' | 'week' | 'month') => ({ day: 'jour', week: 'semaine', month: 'mois' })[g];

/** Position (0..1) de `v` entre `min` et `max` ; 0,5 si l'intervalle est nul. */
function ratio(v: bigint, min: bigint, max: bigint): number {
  if (max === min) return 0.5;
  return Number(((v - min) * 100_000n) / (max - min)) / 100_000;
}

export function BalanceChart({ series, granularity }: { series: SeriesPoint[]; granularity: 'day' | 'week' | 'month' }) {
  if (series.length === 0) return null;
  const values = series.map((p) => big(p.balance));
  // La base de l'axe suit le plus bas solde observé (pas de zéro forcé) ; la ligne rouge marque le zéro quand il est dans l'intervalle.
  let min = values.reduce((a, b) => (b < a ? b : a));
  let max = values.reduce((a, b) => (b > a ? b : a));
  if (min === max) {
    min -= 1n;
    max += 1n;
  }
  const t0 = dayMs(series[0]!.date);
  const t1 = Math.max(dayMs(series[series.length - 1]!.date), t0 + 86_400_000);
  const x = (d: string) => PAD.l + ((dayMs(d) - t0) / (t1 - t0)) * (W - PAD.l - PAD.r);
  const y = (v: bigint) => PAD.t + (1 - ratio(v, min, max)) * (H - PAD.t - PAD.b);
  const pts = series.map((p, i) => ({ x: x(p.date), y: y(values[i]!), p, v: values[i]! }));

  // Courbe en escalier : le solde reste constant jusqu'au mouvement suivant.
  let d = `M ${pts[0]!.x.toFixed(1)} ${pts[0]!.y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) d += ` H ${pts[i]!.x.toFixed(1)} V ${pts[i]!.y.toFixed(1)}`;
  d += ` H ${(W - PAD.r).toFixed(1)}`;
  const area = `${d} V ${H - PAD.b} H ${pts[0]!.x.toFixed(1)} Z`;
  const ticks = [0n, 1n, 2n, 3n, 4n].map((i) => min + ((max - min) * i) / 4n);
  const zeroY = min < 0n && max > 0n ? y(0n) : null;
  const xLabels = [series[0]!.date, series[Math.floor((series.length - 1) / 2)]!.date, series[series.length - 1]!.date].filter(
    (v, i, a) => a.indexOf(v) === i,
  );

  return (
    <figure className="space-y-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label={`Évolution du solde calculé, par ${stepLabel(granularity)}`}
      >
        {ticks.map((t, i) => (
          <g key={i} className="text-line">
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="currentColor" strokeWidth="1" strokeDasharray="3 4" opacity="0.6" />
            <text x={PAD.l + 2} y={y(t) - 3} className="fill-dim" fontSize="10">
              {signed(t)}
            </text>
          </g>
        ))}
        {zeroY !== null && (
          <line x1={PAD.l} x2={W - PAD.r} y1={zeroY} y2={zeroY} className="stroke-crimson" strokeWidth="1.2" opacity="0.8" />
        )}
        <path d={area} className="fill-gold" opacity="0.1" />
        <path d={d} fill="none" className="stroke-gold" strokeWidth="2.2" strokeLinejoin="round" />
        {pts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r="3.2" className="fill-gold">
            <title>{`${dayLabel(p.p.date)} : solde ${signed(p.v)} pièces${p.p.opening ? ' (ouverture)' : ` (+${formatAmount(p.p.in)} / −${formatAmount(p.p.out)})`}`}</title>
          </circle>
        ))}
        {xLabels.map((l) => (
          <text key={l} x={Math.min(Math.max(x(l), 24), W - 24)} y={H - 8} textAnchor="middle" className="fill-dim" fontSize="10">
            {dayLabel(l)}
          </text>
        ))}
      </svg>
      <details className="text-xs text-dim">
        <summary className="flex min-h-11 cursor-pointer select-none items-center">Voir les valeurs du graphique</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[22rem] text-left">
            <caption className="sr-only">Solde calculé à la fin de chaque pas</caption>
            <thead>
              <tr>
                <th className="py-1 pr-3 font-medium">Pas ({stepLabel(granularity)})</th>
                <th className="py-1 pr-3 text-right font-medium">Entrées</th>
                <th className="py-1 pr-3 text-right font-medium">Sorties</th>
                <th className="py-1 text-right font-medium">Solde</th>
              </tr>
            </thead>
            <tbody>
              {series.map((p, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="py-1 pr-3">{p.opening ? `${dayLabel(p.date)} (ouverture)` : dayLabel(p.date)}</td>
                  <td className="py-1 pr-3 text-right tabular-nums">{formatAmount(p.in)}</td>
                  <td className="py-1 pr-3 text-right tabular-nums">{formatAmount(p.out)}</td>
                  <td className="py-1 text-right tabular-nums">{signed(big(p.balance))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

export function FlowChart({ series, granularity }: { series: SeriesPoint[]; granularity: 'day' | 'week' | 'month' }) {
  const rows = series.filter((p) => !p.opening);
  if (rows.length === 0) return <p className="text-sm text-dim">Aucun mouvement compté sur cette période.</p>;
  let max = 1n;
  for (const r of rows) {
    max = big(r.in) > max ? big(r.in) : max;
    max = big(r.out) > max ? big(r.out) : max;
  }
  const slot = (W - PAD.l - PAD.r) / rows.length;
  const bw = Math.max(1.5, Math.min(18, slot * 0.38));
  const h = (v: string) => ratio(big(v), 0n, max) * (H - PAD.t - PAD.b);
  const base = H - PAD.b;
  return (
    <figure className="space-y-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label={`Entrées et sorties d’argent par ${stepLabel(granularity)}`}
      >
        <line x1={PAD.l} x2={W - PAD.r} y1={base} y2={base} className="stroke-line" strokeWidth="1" />
        <text x={PAD.l + 2} y={PAD.t + 6} className="fill-dim" fontSize="10">
          max. {formatAmount(max.toString())}
        </text>
        {rows.map((r, i) => {
          const cx = PAD.l + slot * (i + 0.5);
          return (
            <g key={r.date}>
              <rect x={cx - bw - 0.5} y={base - h(r.in)} width={bw} height={h(r.in)} className="fill-ok" rx="1.5">
                <title>{`${dayLabel(r.date)} : entrées ${formatAmountText(r.in)}`}</title>
              </rect>
              <rect x={cx + 0.5} y={base - h(r.out)} width={bw} height={h(r.out)} className="fill-crimson" rx="1.5">
                <title>{`${dayLabel(r.date)} : sorties ${formatAmountText(r.out)}`}</title>
              </rect>
            </g>
          );
        })}
        <text x={PAD.l} y={H - 8} className="fill-dim" fontSize="10">
          {dayLabel(rows[0]!.date)}
        </text>
        <text x={W - PAD.r} y={H - 8} textAnchor="end" className="fill-dim" fontSize="10">
          {dayLabel(rows[rows.length - 1]!.date)}
        </text>
      </svg>
      <figcaption className="flex flex-wrap gap-4 text-xs text-dim">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-ok" aria-hidden="true" /> Entrées
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-crimson" aria-hidden="true" /> Sorties
        </span>
      </figcaption>
    </figure>
  );
}

const TONES = ['bg-crimson', 'bg-gold', 'bg-ok', 'bg-dim', 'bg-fg/70'];

/** Répartition par catégorie : barres horizontales avec montant exact, nombre d'opérations et part (jamais la couleur seule). */
export function ShareBars({ items, empty, tone }: { items: CategoryShare[]; empty: string; tone?: string }) {
  if (items.length === 0) return <p className="text-sm text-dim">{empty}</p>;
  return (
    <ul className="space-y-3">
      {items.map((it, i) => (
        <li key={`${it.kind}-${it.categoryId ?? it.name}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span className="min-w-0 break-words font-medium">{it.name}</span>
            <span className="tabular-nums text-dim">
              <span className="text-fg">{formatAmountText(it.amount)}</span> ·{' '}
              {(it.sharePermille / 10).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} % ·{' '}
              {it.count.toLocaleString('fr-FR')} op.
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-panel-2" role="presentation">
            <div
              className={`h-full rounded-full ${tone ?? TONES[i % TONES.length]}`}
              style={{ width: `${Math.max(it.sharePermille / 10, it.sharePermille > 0 ? 1 : 0)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
