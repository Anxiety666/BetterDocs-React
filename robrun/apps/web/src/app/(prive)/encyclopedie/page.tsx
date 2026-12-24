import Link from 'next/link';
import { ITEM_CATEGORY_LABELS_FR, dailyDiscoveries, knowledgeFacets, type KnowledgeKind } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import type { IconName } from '@/components/icons';
import { Emblem, emblemKindOf } from '@/components/ui/emblems';
import { GlyphNote } from '@/components/ui/glyphs';
import type { UniverseId } from '@/lib/universe';
import { MyShortcuts, WikiSearchBox } from '@/components/wiki/wiki-client';
import { WikiNav } from '@/components/wiki/wiki-ui';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Encyclopédie ROB RUN' };

/** Teinte et icône de chaque catégorie : repères visuels (aucune image du jeu). */
const LOOK: Record<KnowledgeKind, { u: UniverseId; icon: IconName }> = {
  KEY: { u: 'wiki', icon: 'keys' },
  WEAPON: { u: 'strategy', icon: 'bolt' },
  HEIST: { u: 'home', icon: 'shield' },
  ITEM: { u: 'wiki', icon: 'coin' },
  ARMOR: { u: 'clan', icon: 'shield' },
  VEHICLE: { u: 'live', icon: 'globe' },
  GUIDE: { u: 'academy', icon: 'scroll' },
  MECHANIC: { u: 'intel', icon: 'cog' },
  TIP: { u: 'live', icon: 'flask' },
  GLOSSARY: { u: 'admin', icon: 'scroll' },
  LOCATION: { u: 'live', icon: 'globe' },
};
const KIND_FR_HUB: Partial<Record<string, string>> = {
  WEAPON: 'Arme',
  HEIST: 'Braquage',
  GUIDE: 'Guide',
  VEHICLE: 'Véhicule',
  MECHANIC: 'Mécanique',
  KEY: 'Clé',
  TIP: 'Astuce',
};
/** Scène par catégorie (images originales de `public/scenes/`, catalogue `lib/premium-art.ts`). */
const TILE_SCENE: Record<string, string | undefined> = {
  WEAPON: 'cat-armes',
  VEHICLE: 'cat-vehicules',
  ARMOR: 'cat-protections',
  KEY: 'cat-cles-outils',
  ITEM: 'cat-collection',
  HEIST: 'cat-braquages',
  GUIDE: 'cat-guides',
  MECHANIC: 'cat-mecaniques',
  TIP: 'cat-astuces',
  GLOSSARY: 'cat-glossaire',
};
const FEATURED = new Set<KnowledgeKind>(['WEAPON', 'HEIST', 'VEHICLE', 'GUIDE']);

const TILES: { kind: KnowledgeKind; label: string; text: string }[] = [
  { kind: 'KEY', label: 'Clés et cartes', text: 'Où elles s’utilisent, combien elles valent.' },
  { kind: 'WEAPON', label: 'Armes', text: 'Dégâts, portée, cadence, prix.' },
  { kind: 'HEIST', label: 'Braquages', text: 'Matériel, clés, butin et sécurité.' },
  { kind: 'ITEM', label: 'Objets', text: 'Prix d’achat, de revente, rareté.' },
  { kind: 'ARMOR', label: 'Protections', text: 'Protections et sacs.' },
  { kind: 'VEHICLE', label: 'Véhicules', text: 'Voitures et hélicoptère.' },
  { kind: 'GUIDE', label: 'Guides', text: 'Pas à pas pour progresser.' },
  { kind: 'MECHANIC', label: 'Mécaniques', text: 'Règles du jeu : notoriété, peine, Wipe, police.' },
  { kind: 'TIP', label: 'Astuces', text: 'Astuces et erreurs fréquentes.' },
  { kind: 'GLOSSARY', label: 'Glossaire', text: 'Le vocabulaire du jeu, en français et en anglais.' },
];

/** Pistes éditoriales : des chemins de lecture à travers l'encyclopédie, vers des recherches filtrées existantes (aucune donnée inventée). */
const TRAILS: { title: string; text: string; steps: [string, string][] }[] = [
  {
    title: 'Premiers pas',
    text: 'Comprendre le jeu avant de se lancer.',
    steps: [
      ['Les guides débutant', '/encyclopedie/recherche?type=GUIDE&niveau=BEGINNER'],
      ['Les mécaniques du jeu', '/encyclopedie/recherche?type=MECHANIC'],
      ['Le glossaire', '/encyclopedie/recherche?type=GLOSSARY'],
    ],
  },
  {
    title: 'S’équiper',
    text: 'Choisir ses armes, véhicules et objets.',
    steps: [
      ['Les armes', '/encyclopedie/recherche?type=WEAPON'],
      ['Les véhicules', '/encyclopedie/recherche?type=VEHICLE'],
      ['Comparer dans STRATEGY', '/strategie?onglet=equipement'],
    ],
  },
  {
    title: 'Gagner plus sûrement',
    text: 'Braquages, rentabilité et fiabilité des données.',
    steps: [
      ['Les braquages', '/encyclopedie/recherche?type=HEIST'],
      ['Les astuces', '/encyclopedie/recherche?type=TIP'],
      ['Les fiches à revérifier', '/encyclopedie/recherche?fiab=OUTDATED'],
    ],
  },
];

export default async function WikiHome() {
  const ctx = await requireRoute('/encyclopedie');
  const [facets, disco] = await Promise.all([knowledgeFacets(getDeps().prisma), dailyDiscoveries(getDeps().prisma, new Date(), 3)]);
  const count = (k: string) => facets.filter((f) => f.kind === k).reduce((n, f) => n + f.count, 0);
  const total = facets.reduce((n, f) => n + f.count, 0);
  const itemCats = facets.filter((f) => f.kind === 'ITEM').sort((a, b) => b.count - a.count);
  return (
    <AppShell
      ctx={ctx}
      current="/encyclopedie"
      title="Encyclopédie ROB RUN"
      subtitle="Les connaissances du jeu en français, avec leur source, leur date de vérification et leur niveau de fiabilité."
    >
      <div className="space-y-8">
        <WikiNav />
        <WikiSearchBox />
        <MyShortcuts />
        {(disco.tip !== null || disco.picks.length > 0) && (
          <section aria-labelledby="wiki-disco" className="space-y-3" data-u="wiki" data-volatile>
            <h2 id="wiki-disco" className="sec-title">
              À découvrir aujourd’hui
            </h2>
            <ul className="grid gap-3 md:grid-cols-3">
              {[...(disco.tip ? [disco.tip] : []), ...disco.picks].slice(0, 3).map((d, i) => (
                <li key={d.slug}>
                  <Link href={`/encyclopedie/${d.slug}`} className="tile h-full min-h-32">
                    <span className="chip chip-u self-start">
                      {i === 0 && disco.tip ? 'Astuce du jour' : (KIND_FR_HUB[d.kind] ?? 'Fiche')}
                    </span>
                    <span className="display mt-2 text-lg leading-snug">{d.title}</span>
                    <span className="line-clamp-2 text-sm text-dim">{d.summary}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section aria-labelledby="wiki-trails" className="space-y-3" data-u="wiki">
          <h2 id="wiki-trails" className="sec-title">
            Pistes de lecture
          </h2>
          <ol className="grid gap-3 md:grid-cols-3">
            {TRAILS.map((t) => (
              <li key={t.title} className="wiki-trail">
                <p className="display text-lg">{t.title}</p>
                <p className="text-sm text-dim">{t.text}</p>
                <ol className="wiki-trail-steps">
                  {t.steps.map(([label, href], i) => (
                    <li key={href}>
                      <Link href={href} className="wiki-trail-link">
                        <span className="wiki-trail-n" aria-hidden="true">
                          {i + 1}
                        </span>
                        {label}
                      </Link>
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ol>
        </section>
        {total === 0 ? (
          <div className="card p-6">
            <p className="font-medium">L’encyclopédie est vide pour l’instant.</p>
            <p className="mt-1 text-sm text-dim">Un administrateur de l’encyclopédie doit lancer le premier import des données.</p>
          </div>
        ) : (
          <section aria-labelledby="wiki-cats" className="space-y-4" data-u="wiki">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="wiki-cats" className="sec-title">
                Parcourir par catégorie
              </h2>
              <p className="text-sm text-muted tabular-nums">{total.toLocaleString('fr-FR')} fiches publiées</p>
            </div>
            <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[...TILES]
                .sort((x, y) => Number(FEATURED.has(y.kind)) - Number(FEATURED.has(x.kind)))
                .map((t) => {
                  const big = FEATURED.has(t.kind);
                  return (
                    <li key={t.kind} data-u={LOOK[t.kind].u} className={big ? 'lg:row-span-1' : undefined}>
                      <Link
                        href={`/encyclopedie/recherche?type=${t.kind}`}
                        className={`tile group relative isolate h-full overflow-hidden ${big ? 'min-h-44' : 'min-h-32'}`}
                      >
                        {TILE_SCENE[t.kind] ? (
                          <>
                            {/* Scène originale générée par IA (jamais une image du jeu) : voir la note sous la grille. */}
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={`/scenes/${TILE_SCENE[t.kind]}.webp`}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              className="absolute inset-0 -z-10 h-full w-full object-cover opacity-70 transition-[transform,opacity] duration-300 group-hover:scale-105"
                            />
                            <span
                              aria-hidden="true"
                              className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/45 to-black/10"
                            />
                          </>
                        ) : null}
                        <span className="flex items-start justify-between">
                          {TILE_SCENE[t.kind] ? (
                            <span aria-hidden="true" />
                          ) : (
                            <Emblem kind={emblemKindOf(t.kind)} className="h-9 w-[4.5rem] u-text opacity-80" />
                          )}
                          <span className="stat-num u-text drop-shadow">{count(t.kind).toLocaleString('fr-FR')}</span>
                        </span>
                        <span className="display mt-auto text-lg">{t.label}</span>
                        <span className="line-clamp-2 text-xs text-dim">{t.text}</span>
                      </Link>
                    </li>
                  );
                })}
            </ul>
            <GlyphNote />
            <div>
              <h3 className="text-sm font-medium text-dim">Commencer ici</h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {[
                  ['Guides débutant', '/encyclopedie/recherche?type=GUIDE&niveau=BEGINNER'],
                  ['Guides intermédiaire', '/encyclopedie/recherche?type=GUIDE&niveau=INTERMEDIATE'],
                  ['Guides expert', '/encyclopedie/recherche?type=GUIDE&niveau=EXPERT'],
                  ['Fiches à revérifier', '/encyclopedie/recherche?fiab=OUTDATED'],
                  ['Outils et comparateurs', '/encyclopedie/outils'],
                ].map(([label, href]) => (
                  <li key={href}>
                    <Link href={href!} className="chip chip-u !min-h-11 hover:brightness-125 lg:!min-h-9">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            {itemCats.length > 0 && (
              <div>
                <h3 className="text-sm font-medium text-dim">Objets par famille</h3>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {itemCats.map((c) => (
                    <li key={c.category}>
                      <Link
                        href={`/encyclopedie/recherche?type=ITEM&cat=${encodeURIComponent(c.category)}`}
                        className="chip !min-h-11 hover:text-fg lg:!min-h-9"
                      >
                        {ITEM_CATEGORY_LABELS_FR[c.category] ?? c.category}
                        <span className="text-xs text-muted tabular-nums">{c.count}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
        <section aria-label="Aller plus loin" className="flex flex-wrap gap-2">
          <Link href="/strategie" className="chip chip-u !min-h-11 lg:!min-h-9">
            Comparer dans STRATEGY
          </Link>
          <Link href="/academie" className="chip !min-h-11 hover:text-fg lg:!min-h-9">
            Apprendre à l’Académie
          </Link>
          <Link href="/zobium-intelligence" className="chip !min-h-11 hover:text-fg lg:!min-h-9">
            Poser une question à ZOBIUM INTELLIGENCE
          </Link>
          <Link href="/live" className="chip !min-h-11 hover:text-fg lg:!min-h-9">
            Dernières mises à jour
          </Link>
        </section>
        <p className="text-sm text-muted">
          Données structurées de{' '}
          <a href="https://metaforge.app/rob-run" className="underline underline-offset-2" rel="noreferrer noopener" target="_blank">
            MetaForge
          </a>
          . Une information « À confirmer » n’a qu’une source : vérifiez-la en jeu avant de vous y fier.
        </p>
      </div>
    </AppShell>
  );
}
