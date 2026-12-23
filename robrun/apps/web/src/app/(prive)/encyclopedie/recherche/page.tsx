import Link from 'next/link';
import { GameIcon } from '@/components/ui/game-icon';
import { EMPTY_ICON } from '@/lib/premium-art';
import {
  DIFFICULTIES,
  DIFFICULTY_LABELS_FR,
  ITEM_CATEGORY_LABELS_FR,
  KIND_LABELS_FR,
  KNOWLEDGE_KINDS,
  RELIABILITIES,
  RELIABILITY_LABELS_FR,
  knowledgeFacets,
  searchKnowledge,
  type Difficulty,
  type KnowledgeKind,
  type Reliability,
} from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { WikiSearchBox } from '@/components/wiki/wiki-client';
import { InventoryGrid, type InvEntry } from '@/components/wiki/inventory-grid';
import {
  EntryCard,
  EntryCompact,
  EntryRow,
  FamilyCard,
  WikiNav,
  familyOf,
  parseFacts,
  RARITIES,
  type CardEntry,
} from '@/components/wiki/wiki-ui';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';
import { SceneBand } from '@/components/ui/scene-band';
import { CATEGORY_SCENE } from '@/lib/premium-art';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Recherche — Encyclopédie ROB RUN' };

type Params = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Natures de contenu présentées en vignettes ; les autres (guides, astuces, glossaire…) se lisent mieux en liste. */
const GRID_KINDS = new Set<string>(['WEAPON', 'VEHICLE', 'KEY', 'ITEM', 'ARMOR', 'HEIST', 'LOCATION']);
const SORTS = [
  ['pertinence', 'Pertinence'],
  ['nom', 'Nom (A → Z)'],
  ['fiabilite', 'Fiabilité'],
] as const;
type Sort = (typeof SORTS)[number][0];
const RELIABILITY_RANK: Record<string, number> = { OFFICIAL: 0, MULTI_SOURCE: 1, COMMUNITY_TESTED: 2, TO_CONFIRM: 3, OUTDATED: 4 };
const humanize = (c: string) => c.replace(/[-_]+/g, ' ').replace(/^./, (m) => m.toUpperCase());
const catLabel = (c: string) => ITEM_CATEGORY_LABELS_FR[c] ?? humanize(c);

const STRATEGY_TAB: Partial<Record<string, [string, string]>> = {
  WEAPON: ['armes', 'Comparer les armes'],
  VEHICLE: ['vehicules', 'Comparer les véhicules'],
  HEIST: ['braquage', 'Planifier un braquage'],
};

export default async function WikiSearch({ searchParams }: { searchParams: Params }) {
  const ctx = await requireRoute('/encyclopedie');
  const sp = await searchParams;
  const q = (one(sp.q) ?? '').slice(0, 80);
  const type = (KNOWLEDGE_KINDS as readonly string[]).includes(one(sp.type) ?? '') ? (one(sp.type) as KnowledgeKind) : undefined;
  const cat = /^[a-z0-9-]{1,40}$/.test(one(sp.cat) ?? '') ? one(sp.cat) : undefined;
  const lvl = (DIFFICULTIES as readonly string[]).includes(one(sp.niveau) ?? '') ? (one(sp.niveau) as Difficulty) : undefined;
  const fiab = (RELIABILITIES as readonly string[]).includes(one(sp.fiab) ?? '') ? (one(sp.fiab) as Reliability) : undefined;
  const rar = RARITIES.some(([l]) => l === one(sp.rar)) ? one(sp.rar) : undefined;
  const requestedSort = SORTS.find(([k]) => k === one(sp.tri))?.[0];
  const sort: Sort = requestedSort ?? (q ? 'pertinence' : 'nom');
  const viewParam = one(sp.vue);
  const pgRaw = Number(one(sp.pg) ?? '1');
  const pg = Number.isInteger(pgRaw) && pgRaw >= 1 && pgRaw <= 100 ? pgRaw : 1;
  const prisma = getDeps().prisma;
  // Vue « inventaire » : par défaut pour les natures d'objets, sauf choix contraire dans l'adresse.
  const inventoryWanted =
    viewParam === 'inventaire' || (!viewParam && !!type && GRID_KINDS.has(type) && type !== 'HEIST' && type !== 'LOCATION');
  const pageSize = inventoryWanted ? 96 : 50;
  const [rawAll, facets] = await Promise.all([
    searchKnowledge(prisma, q, {
      kinds: type ? [type] : undefined,
      category: cat,
      difficulty: lvl,
      reliability: fiab,
      rarity: rar,
      limit: pageSize + 1,
      offset: (pg - 1) * pageSize,
    }),
    knowledgeFacets(prisma),
  ]);
  const hasNext = rawAll.length > pageSize;
  const hits = rawAll.slice(0, pageSize);
  if (sort === 'nom') hits.sort((a, b) => (a.nameFr ?? a.nameEn).localeCompare(b.nameFr ?? b.nameEn, 'fr'));
  else if (sort === 'fiabilite')
    hits.sort(
      (a, b) =>
        (RELIABILITY_RANK[a.reliability] ?? 9) - (RELIABILITY_RANK[b.reliability] ?? 9) ||
        (a.nameFr ?? a.nameEn).localeCompare(b.nameFr ?? b.nameEn, 'fr'),
    );
  const compact = viewParam === 'compacte';
  const inventory = inventoryWanted && hits.length > 0;
  const grid =
    compact || inventory
      ? false
      : viewParam
        ? viewParam === 'grille'
        : type
          ? GRID_KINDS.has(type)
          : hits.length > 0 && hits.every((h) => GRID_KINDS.has(h.kind));

  const cats = type
    ? facets
        .filter((f) => f.kind === type)
        .sort((a, b) => b.count - a.count)
        .slice(0, 24)
    : [];
  const groupOn = one(sp.grp) !== 'non';
  const link = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const cur: Record<string, string | undefined> = {
      q: q || undefined,
      type,
      cat,
      niveau: lvl,
      fiab,
      rar,
      tri: requestedSort,
      vue: viewParam,
      grp: one(sp.grp) === 'non' ? 'non' : undefined,
      ...patch,
    };
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v);
    const s = p.toString();
    return `/encyclopedie/recherche${s ? `?${s}` : ''}`;
  };
  const here = link({});
  const chip = (label: string, href: string, on: boolean, count?: number) => (
    <li key={label}>
      <Link
        href={href}
        aria-current={on ? 'true' : undefined}
        className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm lg:min-h-9 ${
          on ? 'border-signal bg-panel-3 text-fg' : 'border-line bg-panel text-dim hover:text-fg'
        }`}
      >
        {label}
        {count !== undefined && <span className="text-xs text-muted tabular-nums">{count}</span>}
      </Link>
    </li>
  );
  const active: { label: string; href: string }[] = [
    ...(q ? [{ label: `« ${q} »`, href: link({ q: undefined }) }] : []),

    ...(cat ? [{ label: catLabel(cat), href: link({ cat: undefined }) }] : []),
    ...(lvl ? [{ label: DIFFICULTY_LABELS_FR[lvl], href: link({ niveau: undefined }) }] : []),
    ...(fiab ? [{ label: RELIABILITY_LABELS_FR[fiab], href: link({ fiab: undefined }) }] : []),
    ...(rar ? [{ label: `Rareté : ${rar}`, href: link({ rar: undefined }) }] : []),
  ];
  // Regroupement VISUEL des variantes (même nom de base + suffixe Mk) : aucune donnée fusionnée, chaque fiche reste liée.
  const cards: { key: string; entry: CardEntry; variants?: CardEntry[] }[] = [];
  {
    const seen = new Map<string, { key: string; entry: CardEntry; variants?: CardEntry[] }>();
    for (const h of hits) {
      const fam = groupOn ? familyOf(h) : null;
      if (!fam) {
        cards.push({ key: h.id, entry: h });
        continue;
      }
      const k = `${h.kind}:${fam}`;
      const ex = seen.get(k);
      if (ex) ex.variants!.push(h);
      else {
        const c = { key: fam, entry: h, variants: [h] };
        seen.set(k, c);
        cards.push(c);
      }
    }
    for (const c of cards) if (c.variants && c.variants.length < 2) delete c.variants;
  }
  const invEntries: InvEntry[] = inventory
    ? hits.map((h) => {
        const f = parseFacts(h.summary);
        const name = h.nameFr ?? h.nameEn;
        const mk = /\bMk\s*(\d+)$/i.exec(name);
        return {
          slug: h.slug,
          name,
          kind: h.kind,
          subtype: f.subtype,
          rarity: f.rarity,
          buy: f.buy,
          sell: f.sell,
          rest: f.rest,
          reliabilityLabel: (RELIABILITY_LABELS_FR as Record<string, string | undefined>)[h.reliability] ?? 'À confirmer',
          href: `/encyclopedie/${h.slug}?de=${encodeURIComponent(here)}`,
          mk: mk ? Number(mk[1]) : null,
          strategyTab: h.kind === 'WEAPON' ? 'armes' : h.kind === 'VEHICLE' ? 'vehicules' : null,
        };
      })
    : [];
  const title = type ? `${KIND_LABELS_FR[type]}s` : q ? `Résultats pour « ${q} »` : 'Toutes les fiches';
  const strat = type ? STRATEGY_TAB[type] : undefined;
  const filtersOpen = lvl !== undefined || fiab !== undefined || rar !== undefined;
  return (
    <AppShell
      ctx={ctx}
      current="/encyclopedie"
      title={title}
      subtitle="Recherche tolérante aux fautes de frappe ; les synonymes français et anglais sont compris."
      variant="contextual"
      back={{ href: '/encyclopedie', label: 'Encyclopédie' }}
    >
      <div className="space-y-5">
        <WikiNav active={type} />
        <WikiSearchBox initial={q} />

        {cat && CATEGORY_SCENE[cat] && <SceneBand scene={CATEGORY_SCENE[cat]!} title={catLabel(cat)} />}

        {cats.length > 1 && (
          <nav aria-label="Sous-catégories">
            <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
              {chip('Toutes', link({ cat: undefined }), !cat)}
              {cats.map((c) => chip(catLabel(c.category), link({ cat: c.category }), cat === c.category, c.count))}
            </ul>
          </nav>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-dim tabular-nums" aria-live="polite">
            <strong className="text-fg">{hits.length}</strong>{' '}
            {hasNext || pg > 1 ? `résultats affichés (page ${pg})` : `résultat${hits.length > 1 ? 's' : ''}`}
          </p>
          <div className="-mx-4 hidden w-[calc(100%+2rem)] items-center gap-2 overflow-x-auto px-4 text-sm sm:mx-0 sm:flex sm:w-auto sm:overflow-visible sm:px-0">
            {!inventory && (
              <>
                <span className="text-muted">Trier</span>
                <ul className="flex shrink-0 gap-1.5">
                  {SORTS.filter(([k]) => k !== 'pertinence' || q).map(([k, label]) => chip(label, link({ tri: k }), sort === k))}
                </ul>
              </>
            )}
            <span className="ml-2 text-muted">Vue</span>
            <ul className="flex shrink-0 gap-1.5">
              {chip('Inventaire', link({ vue: 'inventaire' }), inventory)}
              {chip('Grille', link({ vue: 'grille' }), grid)}
              {chip('Compacte', link({ vue: 'compacte' }), compact)}
              {chip('Liste', link({ vue: 'liste' }), !grid && !compact && !inventory)}
            </ul>
            {hits.some((h) => familyOf(h)) && (
              <ul className="flex shrink-0 gap-1.5">
                {chip(groupOn ? 'Variantes regroupées' : 'Variantes séparées', link({ grp: groupOn ? 'non' : undefined }), groupOn)}
              </ul>
            )}
          </div>
        </div>

        {/* Téléphone : un seul bouton replie tri, vue, variantes, niveau et fiabilité (le reste est sur une ligne). */}
        <details className="card px-4 sm:hidden" open={filtersOpen}>
          <summary className="flex min-h-11 cursor-pointer select-none items-center justify-between text-sm font-medium">
            <span>Trier et filtrer</span>
            <span className="text-xs text-muted">
              {active.length > 0 ? `${active.length} actif${active.length > 1 ? 's' : ''}` : 'Affichage'}
            </span>
          </summary>
          <div className="space-y-3 pb-3">
            {!inventory && (
              <div>
                <p className="text-xs text-muted">Trier</p>
                <ul className="mt-1.5 flex flex-wrap gap-2">
                  {SORTS.filter(([k]) => k !== 'pertinence' || q).map(([k, label]) => chip(label, link({ tri: k }), sort === k))}
                </ul>
              </div>
            )}
            <div>
              <p className="text-xs text-muted">Vue</p>
              <ul className="mt-1.5 flex flex-wrap gap-2">
                {chip('Inventaire', link({ vue: 'inventaire' }), inventory)}
                {chip('Grille', link({ vue: 'grille' }), grid)}
                {chip('Compacte', link({ vue: 'compacte' }), compact)}
                {chip('Liste', link({ vue: 'liste' }), !grid && !compact && !inventory)}
              </ul>
            </div>
            <div>
              <p className="text-xs text-muted">Niveau</p>
              <ul className="mt-1.5 flex flex-wrap gap-2">
                {chip('Tous', link({ niveau: undefined }), !lvl)}
                {DIFFICULTIES.map((d) => chip(DIFFICULTY_LABELS_FR[d], link({ niveau: d }), lvl === d))}
              </ul>
            </div>
            <div>
              <p className="text-xs text-muted">Fiabilité</p>
              <ul className="mt-1.5 flex flex-wrap gap-2">
                {chip('Toutes', link({ fiab: undefined }), !fiab)}
                {RELIABILITIES.map((r) => chip(RELIABILITY_LABELS_FR[r], link({ fiab: r }), fiab === r))}
              </ul>
            </div>
            <div>
              <p className="text-xs text-muted">Rareté</p>
              <ul className="mt-1.5 flex flex-wrap gap-2">
                {chip('Toutes', link({ rar: undefined }), !rar)}
                {RARITIES.map(([l]) => chip(l, link({ rar: l }), rar === l))}
              </ul>
            </div>
          </div>
        </details>

        {active.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" aria-label="Filtres actifs">
            {active.map((a) => (
              <Link
                key={a.label}
                href={a.href}
                className="chip chip-u !min-h-11 gap-1.5 hover:brightness-125 lg:!min-h-9"
                aria-label={`Retirer le filtre ${a.label}`}
              >
                {a.label} <span aria-hidden="true">✕</span>
              </Link>
            ))}
            {active.length > 1 && (
              <Link
                href="/encyclopedie/recherche"
                className="inline-flex min-h-11 items-center px-2 text-sm text-dim underline underline-offset-2 lg:min-h-9"
              >
                Tout effacer
              </Link>
            )}
          </div>
        )}

        <details className="card hidden px-4 py-1 sm:block" open={filtersOpen}>
          <summary className="py-3 cursor-pointer select-none text-sm font-medium lg:py-1">
            Plus de filtres : niveau, fiabilité et rareté
          </summary>
          <div className="mt-3 space-y-4">
            <div>
              <p className="text-xs text-muted">Niveau</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {chip('Tous', link({ niveau: undefined }), !lvl)}
                {DIFFICULTIES.map((d) => chip(DIFFICULTY_LABELS_FR[d], link({ niveau: d }), lvl === d))}
              </ul>
            </div>
            <div>
              <p className="text-xs text-muted">Fiabilité</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {chip('Toutes', link({ fiab: undefined }), !fiab)}
                {RELIABILITIES.map((r) => chip(RELIABILITY_LABELS_FR[r], link({ fiab: r }), fiab === r))}
              </ul>
            </div>
            <div>
              <p className="text-xs text-muted">Rareté</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {chip('Toutes', link({ rar: undefined }), !rar)}
                {RARITIES.map(([l]) => chip(l, link({ rar: l }), rar === l))}
              </ul>
            </div>
          </div>
        </details>

        {hits.length === 0 ? (
          <div className="card space-y-4 p-6" data-u="wiki">
            <GameIcon id={EMPTY_ICON.search} size={64} />
            <div>
              <p className="display text-lg">Aucune fiche ne correspond</p>
              <p className="mt-1 text-sm text-dim">
                {active.length > 1
                  ? 'La combinaison de filtres est trop étroite : retirez-en un ci-dessus.'
                  : 'Essayez un mot plus court, le nom anglais, ou parcourez une catégorie.'}
              </p>
            </div>
            <ul className="grid gap-2 sm:grid-cols-2">
              {q && (
                <li>
                  <Link href={`/zobium-intelligence?q=${encodeURIComponent(q)}`} className="tile min-h-14 p-3 text-sm">
                    <span className="font-medium">Poser la question à ZOBIUM INTELLIGENCE</span>
                    <span className="text-xs text-dim">« {q} » sera pré-rempli, sans envoi automatique.</span>
                  </Link>
                </li>
              )}
              <li>
                <Link href="/academie" className="tile min-h-14 p-3 text-sm">
                  <span className="font-medium">Apprendre à l’Académie</span>
                  <span className="text-xs text-dim">Des parcours pour progresser pas à pas.</span>
                </Link>
              </li>
              <li>
                <Link href="/encyclopedie" className="tile min-h-14 p-3 text-sm">
                  <span className="font-medium">Parcourir les catégories</span>
                  <span className="text-xs text-dim">Armes, clés, braquages, guides…</span>
                </Link>
              </li>
              <li>
                <Link href="/live" className="tile min-h-14 p-3 text-sm">
                  <span className="font-medium">Voir les dernières mises à jour</span>
                  <span className="text-xs text-dim">ZOBIUM LIVE : ce qui vient de changer.</span>
                </Link>
              </li>
            </ul>
          </div>
        ) : inventory ? (
          <InventoryGrid label={title} entries={invEntries} />
        ) : grid ? (
          <ul className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-3">
            {cards.map((c) =>
              c.variants ? (
                <FamilyCard key={c.key} base={c.key} variants={c.variants} from={here} />
              ) : (
                <EntryCard key={c.entry.id} e={c.entry} from={here} />
              ),
            )}
          </ul>
        ) : compact ? (
          <ul className="grid gap-2 sm:grid-cols-2">
            {hits.map((h) => (
              <EntryCompact key={h.id} e={h} from={here} />
            ))}
          </ul>
        ) : (
          <ul className="space-y-3">
            {hits.map((h) => (
              <EntryRow key={h.id} e={h} from={here} />
            ))}
          </ul>
        )}

        {(pg > 1 || hasNext) && (
          <nav aria-label="Pages de résultats" className="flex items-center justify-between gap-3">
            {pg > 1 ? (
              <Link href={link({ pg: pg > 2 ? String(pg - 1) : undefined })} className="btn inline-flex min-h-11 items-center px-4">
                ← Page précédente
              </Link>
            ) : (
              <span />
            )}
            <span className="text-sm text-muted tabular-nums">Page {pg}</span>
            {hasNext ? (
              <Link href={link({ pg: String(pg + 1) })} className="btn inline-flex min-h-11 items-center px-4">
                Page suivante →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}

        {hits.length > 0 && (
          <section aria-label="Poursuivre" className="flex flex-wrap gap-2 border-t border-line pt-4 text-sm">
            {strat && (
              <Link href={`/strategie?onglet=${strat[0]}`} className="chip chip-u !min-h-11 hover:brightness-125 lg:!min-h-9">
                {strat[1]}
              </Link>
            )}
            <Link href="/academie" className="chip !min-h-11 hover:text-fg lg:!min-h-9">
              Apprendre à l’Académie
            </Link>
            <Link
              href={q ? `/zobium-intelligence?q=${encodeURIComponent(q)}` : '/zobium-intelligence'}
              className="chip !min-h-11 hover:text-fg lg:!min-h-9"
            >
              {q ? 'Demander à ZOBIUM INTELLIGENCE' : 'Poser une question'}
            </Link>
          </section>
        )}
      </div>
    </AppShell>
  );
}
