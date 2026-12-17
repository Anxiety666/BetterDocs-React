'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { GlyphNote, glyphKindOf } from '../ui/glyphs';
import { GameItemVisual } from '../assets/game-images';
import { createPortal } from 'react-dom';
import { STYLE_LABELS, compareWeapons, fmtMoney, weaponMetrics, type WeaponMetrics } from '@robrun/core/src/strategy/calculators';
import type { StrategyData } from '@robrun/core/src/strategy/types';
import { useFeedback } from '../feedback';
import { Field, Notes, NumberInput, parseAmount } from './ui';

/**
 * Atelier d'armes : consulter, filtrer et COMPARER côte à côte. Seules les statistiques publiées par les fiches sont utilisées ;
 * une valeur absente reste « n.d. » (jamais estimée, jamais classée). Avantages et limites sont DÉDUITS des écarts réels entre
 * les armes choisies : aucun texte de fiche inventé. Calculs dans le navigateur, aucune donnée du clan.
 */
interface Metric {
  id: string;
  label: string;
  /** « high » : plus grand = mieux ; « low » : plus petit = mieux (prix). */
  better: 'high' | 'low';
  get: (r: WeaponMetrics) => number | null;
  show: (n: number) => string;
}
const round1 = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
const METRICS: Metric[] = [
  { id: 'buy', label: 'Prix d’achat', better: 'low', get: (r) => r.buy, show: fmtMoney },
  { id: 'unlock', label: 'Déblocage', better: 'low', get: (r) => r.unlock, show: fmtMoney },
  { id: 'perShot', label: 'Dégâts par tir', better: 'high', get: (r) => r.perShot, show: round1 },
  { id: 'fireRate', label: 'Cadence (tirs/s)', better: 'high', get: (r) => r.fireRate, show: round1 },
  { id: 'dps', label: 'DPS théorique', better: 'high', get: (r) => r.dps, show: round1 },
  { id: 'sustained', label: 'DPS soutenu', better: 'high', get: (r) => r.sustained, show: round1 },
  { id: 'range', label: 'Portée', better: 'high', get: (r) => r.range, show: round1 },
  { id: 'magazine', label: 'Chargeur', better: 'high', get: (r) => r.magazine, show: (n) => String(n) },
  { id: 'valuePerK', label: 'Dégâts soutenus / 1 000 $', better: 'high', get: (r) => r.valuePerK, show: round1 },
];
const SORTS = [
  ['sustained', 'DPS soutenu'],
  ['buy', 'Prix croissant'],
  ['range', 'Portée'],
  ['valuePerK', 'Dégâts par dollar'],
] as const;
type SortId = (typeof SORTS)[number][0];
const MAX_PICK = 4;
const RELIABILITY_NOTE: Record<string, string> = {
  OFFICIAL: 'Source officielle',
  MULTI_SOURCE: 'Plusieurs sources',
  COMMUNITY_TESTED: 'Testé par la communauté',
  TO_CONFIRM: 'À confirmer',
  OUTDATED: 'Peut-être obsolète',
};

interface Best {
  /** Slugs ex æquo au meilleur rang et au dernier rang (vides si moins de deux valeurs comparables ou toutes égales). */
  best: Set<string>;
  worst: Set<string>;
  ref: number | null;
}
function rank(m: Metric, rows: WeaponMetrics[]): Best {
  const vals = rows.map((r) => ({ slug: r.slug, v: m.get(r) })).filter((x): x is { slug: string; v: number } => x.v !== null);
  if (vals.length < 2) return { best: new Set(), worst: new Set(), ref: null };
  const hi = Math.max(...vals.map((x) => x.v));
  const lo = Math.min(...vals.map((x) => x.v));
  if (hi === lo) return { best: new Set(), worst: new Set(), ref: hi };
  const bestV = m.better === 'high' ? hi : lo;
  const worstV = m.better === 'high' ? lo : hi;
  return {
    best: new Set(vals.filter((x) => x.v === bestV).map((x) => x.slug)),
    worst: new Set(vals.filter((x) => x.v === worstV).map((x) => x.slug)),
    ref: bestV,
  };
}
function gap(v: number, ref: number): string | null {
  if (ref === 0 || v === ref) return null;
  const pct = Math.round(((v - ref) / Math.abs(ref)) * 100);
  return `${pct > 0 ? '+' : '−'}${Math.abs(pct)} %`;
}

function MiniBar({ label, value, max, text }: { label: string; value: number | null; max: number; text: string }) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-2 text-sm">
      <span className="text-muted">{label}</span>
      <span className="h-2 rounded-full bg-white/10" aria-hidden="true">
        <span
          className="block h-2 rounded-full bg-[var(--u)]"
          style={{ width: `${value === null ? 0 : Math.max(4, (value / max) * 100)}%` }}
        />
      </span>
      <span className="min-w-12 text-right tabular-nums text-dim">{value === null ? 'n.d.' : text}</span>
    </div>
  );
}

function WeaponCard({
  r,
  max,
  picked,
  full,
  onToggle,
}: {
  r: WeaponMetrics;
  max: { sustained: number; range: number; valuePerK: number };
  picked: boolean;
  full: boolean;
  onToggle: () => void;
}) {
  return (
    <li className={`da-weapon ${picked ? 'da-weapon-on' : ''}`}>
      <div className="da-loot-stage !h-28 u-text" aria-hidden="true">
        <GameItemVisual slug={r.slug} kind={glyphKindOf(r.type ?? r.typeFr)} className="h-16 w-full max-w-56 px-4 opacity-90" />
        <span className="absolute left-3 top-3 rounded-md bg-black/50 px-2 py-0.5 text-xs text-dim">{r.typeFr ?? r.type ?? 'Arme'}</span>
        <span className="absolute right-3 top-3 rounded-md bg-black/60 px-2 py-0.5 text-sm tabular-nums text-fg">
          {r.buy !== null ? fmtMoney(r.buy) : 'n.d.'}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <h3 className="display text-xl">{r.name}</h3>
        <div className="space-y-2">
          <MiniBar label="DPS soutenu" value={r.sustained} max={max.sustained} text={r.sustained !== null ? round1(r.sustained) : ''} />
          <MiniBar label="Portée" value={r.range} max={max.range} text={r.range !== null ? round1(r.range) : ''} />
          <MiniBar label="Par dollar" value={r.valuePerK} max={max.valuePerK} text={r.valuePerK !== null ? round1(r.valuePerK) : ''} />
        </div>
        {r.missing.length > 0 && (
          <p className="text-xs text-gold" role="note">
            Données manquantes : {r.missing.join(', ')}
          </p>
        )}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
          <Link
            href={`/encyclopedie/${r.slug}`}
            className="inline-flex min-h-11 items-center text-sm text-dim underline-offset-4 hover:text-fg hover:underline"
          >
            Fiche · {RELIABILITY_NOTE[r.reliability] ?? 'À confirmer'}
          </Link>
          <button
            type="button"
            aria-pressed={picked}
            disabled={!picked && full}
            onClick={onToggle}
            className={`btn !min-h-11 ${picked ? 'btn-primary' : ''}`}
            title={!picked && full ? `Quatre armes au maximum : retirez-en une` : undefined}
          >
            {picked ? 'Dans la comparaison' : 'Comparer'}
          </button>
        </div>
      </div>
    </li>
  );
}

function CompareView({
  rows,
  canPlanOperation,
  onRemove,
}: {
  rows: WeaponMetrics[];
  canPlanOperation: boolean;
  onRemove: (slug: string) => void;
}) {
  const ranks = useMemo(() => Object.fromEntries(METRICS.map((m) => [m.id, rank(m, rows)])), [rows]);
  const opHref = `/admin/operations?${new URLSearchParams({
    titre: `Sortie : ${rows.map((r) => r.name).join(', ')}`.slice(0, 120),
    objectif: 'Préparer l’équipement de la sortie',
    details: rows
      .map(
        (r) =>
          `- ${r.name}${r.buy !== null ? ` (${fmtMoney(r.buy)})` : ''}${r.sustained !== null ? ` · DPS soutenu ${round1(r.sustained)}` : ''}${r.range !== null ? ` · portée ${round1(r.range)}` : ''}`,
      )
      .join('\n')
      .slice(0, 3000),
  }).toString()}`;
  return (
    <section
      id="comparaison"
      aria-labelledby="cmp-titre"
      className="da-raised da-brackets scroll-mt-24 space-y-4 p-4 sm:p-6"
      data-u="strategy"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="cmp-titre" className="sec-title">
          Comparaison côte à côte
        </h2>
        {canPlanOperation && (
          <Link href={opHref} className="btn !min-h-11">
            Préparer une opération avec ce choix
          </Link>
        )}
      </div>
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <table className="w-full min-w-[34rem] border-separate border-spacing-0 text-left text-sm">
          <caption className="sr-only">Comparaison des armes choisies : la meilleure valeur de chaque ligne est mise en évidence</caption>
          <thead>
            <tr>
              <td className="sticky left-0 z-10 bg-[#1e1a20]" />
              {rows.map((r) => (
                <th key={r.slug} scope="col" className="min-w-36 px-3 pb-3 align-bottom font-normal">
                  <GameItemVisual slug={r.slug} kind={glyphKindOf(r.type ?? r.typeFr)} className="mb-1 h-10 w-24 text-dim" />
                  <span className="block text-xs text-muted">{r.typeFr ?? r.type ?? 'Arme'}</span>
                  <span className="display block text-base text-fg">{r.name}</span>
                  <button
                    type="button"
                    className="mt-1 inline-flex min-h-11 items-center text-xs text-dim underline underline-offset-2"
                    onClick={() => onRemove(r.slug)}
                  >
                    Retirer
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {METRICS.map((m) => {
              const k = ranks[m.id]!;
              return (
                <tr key={m.id}>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 border-t border-white/5 bg-[#1e1a20] px-0 py-3 pr-3 text-sm font-normal text-muted"
                  >
                    {m.label}
                  </th>
                  {rows.map((r) => {
                    const v = m.get(r);
                    const isBest = k.best.has(r.slug);
                    const g = v !== null && k.ref !== null && !isBest ? gap(v, k.ref) : null;
                    return (
                      <td
                        key={r.slug}
                        className={`border-t border-white/5 px-3 py-3 tabular-nums ${isBest ? 'bg-[var(--u-soft)] font-medium text-fg' : 'text-dim'}`}
                      >
                        {v === null ? (
                          <span title="Non documenté dans la fiche">n.d.</span>
                        ) : (
                          <>
                            <span className="block">
                              {m.show(v)}
                              {isBest && <span className="ml-1.5 text-xs u-text">meilleur</span>}
                              {g && <span className="ml-1.5 text-xs text-muted">{g}</span>}
                            </span>
                            {k.ref !== null && v > 0 && k.ref > 0 && (
                              <span className="mt-1 block h-1 rounded-full bg-white/10" aria-hidden="true">
                                <span
                                  className={`block h-1 rounded-full ${isBest ? 'bg-[var(--u)]' : 'bg-white/35'}`}
                                  style={{
                                    width: `${Math.max(6, Math.min(100, m.better === 'high' ? (v / k.ref) * 100 : (k.ref / v) * 100))}%`,
                                  }}
                                />
                              </span>
                            )}
                          </>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {rows.map((r) => {
          const pros = METRICS.filter((m) => ranks[m.id]!.best.has(r.slug)).map((m) => m.label);
          const cons = METRICS.filter((m) => ranks[m.id]!.worst.has(r.slug)).map((m) => m.label);
          return (
            <div key={r.slug} className="rounded-xl bg-white/[0.03] p-3 text-sm">
              <p className="font-medium">{r.name}</p>
              <p className="mt-2 text-xs text-muted">Avantages dans ce lot</p>
              <p className="text-dim">{pros.length ? pros.join(', ') : 'Aucun net avantage mesurable'}</p>
              <p className="mt-2 text-xs text-muted">Limites dans ce lot</p>
              <p className="text-dim">{cons.length ? cons.join(', ') : 'Aucune limite nette'}</p>
              {r.missing.length > 0 && (
                <p className="mt-2 text-xs text-gold">Comparaison incomplète : {r.missing.join(', ')} non documenté.</p>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted">
        Avantages et limites sont déduits des écarts entre ces armes seulement ; ils ne disent rien de la précision, du recul ni des
        munitions, qui ne sont pas modélisés.
      </p>
    </section>
  );
}

export function WeaponsWorkshop({
  data,
  canPlanOperation,
  initialPick,
}: {
  data: StrategyData;
  canPlanOperation: boolean;
  initialPick?: string[] | undefined;
}) {
  const fb = useFeedback();
  const [budget, setBudget] = useState('');
  const [type, setType] = useState('');
  const [sort, setSort] = useState<SortId>('sustained');
  const [picked, setPicked] = useState<string[]>(() =>
    [...new Set(initialPick ?? [])].filter((s) => data.weapons.some((w) => w.slug === s)).slice(0, MAX_PICK),
  );
  const all = useMemo(() => data.weapons.map(weaponMetrics), [data.weapons]);
  const max = useMemo(
    () => ({
      sustained: Math.max(1, ...all.map((r) => r.sustained ?? 0)),
      range: Math.max(1, ...all.map((r) => r.range ?? 0)),
      valuePerK: Math.max(1, ...all.map((r) => r.valuePerK ?? 0)),
    }),
    [all],
  );
  const types = useMemo(() => {
    const m = new Map<string, { label: string; n: number }>();
    for (const w of data.weapons) if (w.type) m.set(w.type, { label: w.typeFr ?? w.type, n: (m.get(w.type)?.n ?? 0) + 1 });
    return [...m.entries()].sort((a, b) => a[1].label.localeCompare(b[1].label, 'fr'));
  }, [data.weapons]);
  const cmp = useMemo(
    () => compareWeapons(data.weapons, { budget: parseAmount(budget), type: type || undefined }),
    [data.weapons, budget, type],
  );
  const sortDef = SORTS.find(([id]) => id === sort)!;
  const rows = useMemo(() => {
    const get = METRICS.find((m) => m.id === sortDef[0])!;
    const low = get.better === 'low';
    return [...cmp.rows].sort((a, b) => {
      const x = get.get(a);
      const y = get.get(b);
      if (x === null && y === null) return 0;
      if (x === null) return 1;
      if (y === null) return -1;
      return low ? x - y : y - x;
    });
  }, [cmp.rows, sortDef]);
  const chosen = picked.map((s) => all.find((r) => r.slug === s)).filter((r): r is WeaponMetrics => r !== undefined);
  const toggle = (slug: string) =>
    setPicked((p) => (p.includes(slug) ? p.filter((s) => s !== slug) : p.length >= MAX_PICK ? p : [...p, slug]));

  return (
    <div className="space-y-6 pb-20">
      <div>
        <h2 className="display text-2xl">Atelier d’armes</h2>
        <p className="mt-1 max-w-3xl text-sm text-dim">
          Filtrez, repérez les profils recommandés, puis choisissez jusqu’à {MAX_PICK} armes pour les comparer côte à côte. Une statistique
          absente de la fiche reste « n.d. » : elle n’est jamais estimée.
        </p>
      </div>

      {cmp.recommendations.length > 0 && (
        <section aria-labelledby="rec-titre" className="space-y-3">
          <h3 id="rec-titre" className="sec-title">
            Recommandations selon la situation
          </h3>
          <ul className="scroll-snap-row -mx-4 px-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
            {cmp.recommendations.map((r) => (
              <li key={r.style} className="da-reco w-[72%] sm:w-auto">
                <p className="da-label">{STYLE_LABELS[r.style].toUpperCase()}</p>
                <p className="display text-lg">{r.name}</p>
                <p className="line-clamp-2 text-xs text-dim sm:line-clamp-none">{r.why}</p>
                <button
                  type="button"
                  className="btn mt-auto !min-h-11 self-start"
                  disabled={picked.includes(r.slug) || picked.length >= MAX_PICK}
                  onClick={() => toggle(r.slug)}
                >
                  {picked.includes(r.slug) ? 'Dans la comparaison' : 'Comparer'}
                </button>
              </li>
            ))}
          </ul>
          <a href="#catalogue" className="inline-flex min-h-11 items-center text-sm u-text sm:hidden">
            Aller aux filtres et au budget ↓
          </a>
          <p className="text-xs text-muted">
            Recommandations calculées sur les armes dont toutes les statistiques nécessaires sont connues, dans votre budget.
          </p>
        </section>
      )}

      {chosen.length >= 2 ? (
        <>
          <button
            type="button"
            className="btn min-h-11"
            onClick={() => {
              const url = `${window.location.origin}/strategie?onglet=armes&cmp=${chosen.map((r) => r.slug).join(',')}`;
              void navigator.clipboard.writeText(url).then(
                () => fb.success('Lien de comparaison copié (armes seulement, aucune donnée personnelle).'),
                () => fb.error('Copie impossible : sélectionnez l’adresse de la page.'),
              );
            }}
          >
            Copier le lien de cette comparaison
          </button>
          <CompareView rows={chosen} canPlanOperation={canPlanOperation} onRemove={toggle} />
        </>
      ) : (
        chosen.length === 1 && (
          <p className="rounded-xl border border-dashed border-line p-4 text-sm text-dim">
            Choisissez une deuxième arme pour lancer la comparaison.
          </p>
        )
      )}

      <section id="catalogue" aria-labelledby="cat-titre" className="scroll-mt-20 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h3 id="cat-titre" className="sec-title">
            Catalogue
          </h3>
          <p className="text-sm text-dim tabular-nums" role="status">
            {rows.length} arme{rows.length > 1 ? 's' : ''}
            {cmp.excludedByBudget > 0 ? ` · ${cmp.excludedByBudget} hors budget masquée${cmp.excludedByBudget > 1 ? 's' : ''}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Type d’arme">
          <button
            type="button"
            aria-pressed={type === ''}
            className={`btn !min-h-11 ${type === '' ? 'btn-primary' : ''}`}
            onClick={() => setType('')}
          >
            Toutes
          </button>
          {types.map(([id, t]) => (
            <button
              key={id}
              type="button"
              aria-pressed={type === id}
              className={`btn !min-h-11 ${type === id ? 'btn-primary' : ''}`}
              onClick={() => setType(id)}
            >
              {t.label} <span className="text-muted">{t.n}</span>
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:max-w-xl">
          <Field id="w-budget" label="Budget maximum ($)" hint="Vide = sans limite">
            <NumberInput id="w-budget" value={budget} onChange={setBudget} step={1000} />
          </Field>
          <Field id="w-sort" label="Trier par">
            <select id="w-sort" className="input" value={sort} onChange={(e) => setSort(e.target.value as SortId)}>
              {SORTS.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line p-5 text-sm text-dim">
            Aucune arme ne correspond à ces filtres. Élargissez le budget ou le type.
          </p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((r) => (
              <WeaponCard
                key={r.slug}
                r={r}
                max={max}
                picked={picked.includes(r.slug)}
                full={picked.length >= MAX_PICK}
                onToggle={() => toggle(r.slug)}
              />
            ))}
          </ul>
        )}
      </section>

      <GlyphNote />
      {cmp.incomplete.length > 0 && (
        <details className="card px-4 py-3 text-sm text-dim">
          <summary className="flex py-3 cursor-pointer items-center text-fg">
            Statistiques manquantes ({cmp.incomplete.length} armes)
          </summary>
          <ul className="mt-2 space-y-1">
            {cmp.incomplete.map((i) => (
              <li key={i.slug}>
                {i.name} : {i.missing.join(', ')}
              </li>
            ))}
          </ul>
        </details>
      )}
      <Notes items={cmp.assumptions} />

      {chosen.length > 0 &&
        createPortal(
          <div
            role="region"
            aria-label="Armes choisies"
            className="fixed inset-x-3 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 flex flex-wrap items-center gap-2 rounded-2xl bg-panel-2 p-2.5 shadow-[0_10px_40px_-8px_rgb(0_0_0/0.9),0_0_0_1px_rgb(255_255_255/0.08)] lg:bottom-4 lg:left-auto lg:right-8 lg:max-w-xl"
          >
            <p className="min-w-0 flex-1 truncate pl-1 text-sm">
              <strong className="font-medium">{chosen.length}</strong>/{MAX_PICK} armes
              <span className="hidden sm:inline"> · {chosen.map((r) => r.name).join(', ')}</span>
            </p>
            {chosen.length >= 2 && (
              <a href="#comparaison" className="btn btn-primary !min-h-11">
                Voir la comparaison
              </a>
            )}
            <button type="button" className="btn !min-h-11" onClick={() => setPicked([])}>
              Vider
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}
