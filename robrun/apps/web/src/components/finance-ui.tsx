import { STATUS_LABEL, formatRatioValue, splitSigned, type BalanceStatus, type RatioKind } from '@/lib/money';
import { Amount } from './coin';
import { Icon } from './icons';

/** Chiffres financiers d'un joueur ou du clan, tels que renvoyés par le serveur (chaînes exactes). */
export interface Figures {
  earned: string;
  spent: string;
  net: string;
  ratioKind: RatioKind;
  ratio: string | null;
  status: BalanceStatus;
  contributionCount: number;
  expenseCount: number;
}

export const PERIODS = [
  ['today', 'Aujourd’hui'],
  ['week', 'Cette semaine'],
  ['month', 'Ce mois-ci'],
  ['all', 'Depuis toujours'],
  ['custom', 'Période personnalisée'],
] as const;
export type PeriodKind = (typeof PERIODS)[number][0];

/** Bénéfice net : vert si positif, rouge si négatif, neutre à 0. Le signe est écrit (jamais la seule couleur). */
export function NetAmount({ value, strong = true }: { value: string; strong?: boolean }) {
  const s = splitSigned(value);
  if (!s) return <span className="text-dim">—</span>;
  const tone = s.sign === '+' ? 'text-ok' : s.sign === '-' ? 'text-signal' : 'text-fg';
  return (
    <span className={tone}>
      <span aria-hidden="true">{s.sign === '+' ? '+' : s.sign === '-' ? '−' : ''}</span>
      <span className="sr-only">{s.sign === '+' ? 'plus ' : s.sign === '-' ? 'moins ' : ''}</span>
      <Amount value={s.abs} strong={strong} />
    </span>
  );
}

/** Ratio de rentabilité : décimal, « ∞ » (aucune dépense) ou « Non classé ». */
export function RatioValue({ kind, ratio }: { kind: RatioKind; ratio: string | null }) {
  if (kind === 'unclassified') return <span className="text-dim">Non classé</span>;
  if (kind === 'infinite') {
    return (
      <span title="Aucune dépense : ratio infini" className="block">
        <span aria-hidden="true" className="text-xl leading-none">
          ∞
        </span>
        <span className="sr-only">infini (aucune dépense)</span>
        <span aria-hidden="true" className="block text-xs font-normal text-dim">
          aucune dépense
        </span>
      </span>
    );
  }
  return <span className="tabular-nums">{formatRatioValue(ratio)}</span>;
}

const STATUS_TONE: Record<BalanceStatus, string> = {
  profitable: 'border-ok/40 text-ok',
  balanced: 'border-gold/40 text-gold',
  deficit: 'border-crimson/40 text-signal',
  unclassified: 'border-line text-dim',
};
export function StatusBadge({ status }: { status: BalanceStatus }) {
  return <span className={`rounded-full border px-2 py-0.5 text-xs ${STATUS_TONE[status]}`}>{STATUS_LABEL[status]}</span>;
}

function Indicator({ label, tone, children, hint }: { label: string; tone: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className={`rounded-lg border bg-panel-2 px-3 py-3 ${tone}`}>
      <dt className="text-xs text-dim">{label}</dt>
      <dd className="mt-1 text-lg font-semibold sm:text-xl">
        {children}
        {/* Dans le <dd> : un <dl> n'accepte que dt/dd comme enfants des groupes (WCAG 1.3.1). */}
        {hint && <p className="mt-1 text-xs font-normal text-dim">{hint}</p>}
      </dd>
    </div>
  );
}

/** Les quatre indicateurs principaux : argent rapporté (vert), argent dépensé (rouge), bénéfice net, ratio de rentabilité. */
export function FinanceIndicators({ f }: { f: Figures }) {
  const n = (c: number, one: string, many: string) => `${c.toLocaleString('fr-FR')} ${c > 1 ? many : one}`;
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Indicateurs financiers">
      <Indicator label="Argent rapporté" tone="border-ok/40" hint={n(f.contributionCount, 'contribution', 'contributions')}>
        <Amount value={f.earned} strong className="text-ok" />
      </Indicator>
      <Indicator label="Argent dépensé" tone="border-crimson/40" hint={n(f.expenseCount, 'dépense', 'dépenses')}>
        <Amount value={f.spent} strong className="text-signal" />
      </Indicator>
      <Indicator label="Bénéfice net" tone="border-line" hint="Rapporté − dépensé">
        <NetAmount value={f.net} />
      </Indicator>
      <Indicator label="Ratio de rentabilité" tone="border-line" hint="Rapporté ÷ dépensé">
        <RatioValue kind={f.ratioKind} ratio={f.ratio} />
      </Indicator>
    </dl>
  );
}

/** Sélecteur de période (Aujourd'hui, Cette semaine, Ce mois-ci, Depuis toujours, Période personnalisée) + dates libres. */
export function PeriodBar({
  period,
  from,
  to,
  onPeriod,
  onFrom,
  onTo,
  idPrefix,
}: {
  period: PeriodKind;
  from: string;
  to: string;
  onPeriod: (p: PeriodKind) => void;
  onFrom: (v: string) => void;
  onTo: (v: string) => void;
  idPrefix: string;
}) {
  return (
    <div className="space-y-3">
      <div
        role="group"
        aria-label="Période"
        className="nav-scroll-x -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
      >
        {PERIODS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={`btn shrink-0 whitespace-nowrap ${period === k ? '!border-crimson/60 !bg-crimson/15' : ''}`}
            aria-pressed={period === k}
            onClick={() => onPeriod(k)}
          >
            {label}
          </button>
        ))}
      </div>
      {period === 'custom' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={`${idPrefix}-from`} className="label">
              Du
            </label>
            <input id={`${idPrefix}-from`} type="date" className="input" value={from} onChange={(e) => onFrom(e.target.value)} />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-to`} className="label">
              Au (inclus)
            </label>
            <input id={`${idPrefix}-to`} type="date" className="input" value={to} onChange={(e) => onTo(e.target.value)} />
          </div>
          {from === '' && to === '' && <p className="text-sm text-dim sm:col-span-2">Indiquez au moins une date de début ou de fin.</p>}
        </div>
      )}
    </div>
  );
}

/** Rappel permanent : les chiffres ne sont que le reflet des transactions saisies. */
export function FinanceDisclaimer({ clan = false }: { clan?: boolean }) {
  return (
    <aside className="flex gap-3 rounded-lg border border-line bg-panel-2/60 p-4 text-sm text-dim">
      <Icon name="info" className="mt-0.5 size-4 shrink-0 text-gold" />
      <p>
        {clan
          ? 'Ce bilan ne reflète que les transactions saisies dans le site (argent virtuel rapporté par les membres, argent dépensé pour eux). Ce n’est PAS le solde réel de la caisse du clan : d’autres dépenses peuvent exister en dehors du système.'
          : 'Argent virtuel du jeu, saisi à la main par les capitaines et officiers. L’argent dépensé pour un joueur n’est pas une dette : ces chiffres ne mesurent ni l’activité ni l’engagement d’un joueur.'}
      </p>
    </aside>
  );
}
