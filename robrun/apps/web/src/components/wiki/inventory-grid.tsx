'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { GameItemVisual } from '../assets/game-images';
import { glyphKindOf } from '../ui/glyphs';

/** Entrée d'inventaire (données lues dans la fiche : rien n'est déduit ni inventé ; champ absent = « n.d. »). */
export interface InvEntry {
  slug: string;
  name: string;
  kind: string;
  subtype: string | null;
  rarity: { label: string; color: string } | null;
  buy: string | null;
  sell: string | null;
  rest: string;
  reliabilityLabel: string;
  href: string;
  mk: number | null;
  strategyTab: string | null;
}

const RARITY_ORDER = ['mythique', 'légendaire', 'épique', 'rare', 'peu commun', 'commun'];
const num = (v: string | null): number | null => {
  if (!v) return null;
  const d = v.replace(/[^0-9]/g, '');
  return d ? Number(d) : null;
};
const SORTS = [
  ['nom', 'Nom'],
  ['rarete', 'Rareté'],
  ['prix', 'Prix d’achat'],
] as const;
type Sort = (typeof SORTS)[number][0];

/**
 * Vue « inventaire » de l'encyclopédie : emplacements carrés façon sac de jeu, bordure de rareté LUE dans la fiche, panneau de détail du selectionné
 * (prix, fiabilité, accès à la fiche et au comparateur). L'image réelle n'apparaît que si le catalogue central la valide ; sinon silhouette originale.
 */
export function InventoryGrid({ entries, label }: { entries: InvEntry[]; label: string }) {
  const [sel, setSel] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>('nom');
  const list = useMemo(() => {
    const l = [...entries];
    if (sort === 'rarete')
      l.sort((a, b) => {
        const ra = a.rarity ? RARITY_ORDER.indexOf(a.rarity.label) : 99;
        const rb = b.rarity ? RARITY_ORDER.indexOf(b.rarity.label) : 99;
        return ra - rb || a.name.localeCompare(b.name, 'fr');
      });
    else if (sort === 'prix') l.sort((a, b) => (num(b.buy) ?? -1) - (num(a.buy) ?? -1) || a.name.localeCompare(b.name, 'fr'));
    return l;
  }, [entries, sort]);
  const cur = list.find((e) => e.slug === sel) ?? null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div>
        <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <label htmlFor="inv-sort" className="text-muted">
            Trier
          </label>
          <select
            id="inv-sort"
            className="input !w-auto min-h-11 lg:min-h-9"
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
          >
            {SORTS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <span className="ml-auto whitespace-nowrap text-xs text-muted tabular-nums">{list.length} emplacements</span>
        </div>
        <ul aria-label={label} className="grid grid-cols-3 gap-2 min-[420px]:grid-cols-4 sm:grid-cols-5 xl:grid-cols-6">
          {list.map((e) => {
            const on = e.slug === sel;
            return (
              <li key={e.slug}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => setSel(on ? null : e.slug)}
                  className="group relative flex aspect-square w-full flex-col items-center justify-between overflow-hidden rounded-xl border bg-[#15121a] p-1.5 text-center transition-colors hover:bg-[#1d1922] aria-pressed:bg-[#221d28]"
                  style={{ borderColor: on ? (e.rarity?.color ?? 'var(--u)') : 'rgb(255 255 255 / 0.1)' }}
                >
                  {e.mk ? (
                    <span className="absolute left-1.5 top-1 rounded bg-black/50 px-1 text-[10px] tabular-nums text-dim">Mk{e.mk}</span>
                  ) : null}
                  <GameItemVisual
                    slug={e.slug}
                    kind={glyphKindOf(`${e.kind} ${e.subtype ?? ''}`)}
                    className="mt-3 h-10 w-full px-1 opacity-90"
                    imgClassName="object-contain"
                  />
                  <span className="line-clamp-2 w-full text-[11px] leading-tight">{e.name}</span>
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-1"
                    style={{ background: e.rarity?.color ?? 'transparent' }}
                  />
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <aside
        aria-label="Détail de l’objet"
        className={`${cur ? 'fixed inset-x-2 bottom-20 z-30 max-h-[55vh] overflow-y-auto shadow-2xl' : 'hidden'} card space-y-3 p-4 lg:sticky lg:top-4 lg:bottom-auto lg:z-0 lg:block lg:max-h-none lg:self-start lg:shadow-none`}
      >
        {cur ? (
          <>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="display text-lg leading-tight">{cur.name}</p>
                <p className="text-xs text-dim">
                  {cur.subtype ?? 'Objet'}
                  {cur.rarity ? (
                    <>
                      {' · '}
                      <span style={{ color: cur.rarity.color }}>{cur.rarity.label}</span>
                    </>
                  ) : null}
                </p>
              </div>
              <button type="button" className="btn !min-h-11 lg:hidden" onClick={() => setSel(null)}>
                Fermer
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-2 rounded-lg bg-black/25 px-3 py-2 text-sm tabular-nums">
              <div>
                <dt className="text-xs text-muted">Achat</dt>
                <dd>{cur.buy ? /[0-9]/.test(cur.buy) ? `${cur.buy} $` : cur.buy : <span className="text-muted">n.d.</span>}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Revente</dt>
                <dd>{cur.sell ? /[0-9]/.test(cur.sell) ? `${cur.sell} $` : cur.sell : <span className="text-muted">n.d.</span>}</dd>
              </div>
            </dl>
            {cur.rest ? <p className="text-sm text-dim">{cur.rest}</p> : null}
            <p className="text-xs text-muted">Fiabilité : {cur.reliabilityLabel}</p>
            <div className="flex flex-wrap gap-2">
              <Link href={cur.href} className="btn-primary inline-flex min-h-11 items-center px-4 text-sm">
                Ouvrir la fiche
              </Link>
              {cur.strategyTab ? (
                <Link
                  href={`/strategie?onglet=${cur.strategyTab}&ajout=${encodeURIComponent(cur.slug)}`}
                  className="btn inline-flex min-h-11 items-center px-4 text-sm"
                >
                  Comparer
                </Link>
              ) : null}
            </div>
          </>
        ) : (
          <p className="text-sm text-dim">
            Sélectionnez un emplacement pour voir ses prix, sa fiabilité et ses accès (fiche, comparateur).
          </p>
        )}
      </aside>
      {!cur && (
        <p className="text-xs text-muted lg:hidden" role="note">
          Touchez un emplacement pour voir ses prix et sa fiabilité.
        </p>
      )}
    </div>
  );
}
