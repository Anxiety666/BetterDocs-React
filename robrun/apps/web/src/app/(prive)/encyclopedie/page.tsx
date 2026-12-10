import Link from 'next/link';
import { ITEM_CATEGORY_LABELS_FR, knowledgeFacets, type KnowledgeKind } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { MyShortcuts, WikiSearchBox } from '@/components/wiki/wiki-client';
import { WikiNav } from '@/components/wiki/wiki-ui';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Encyclopédie ROB RUN' };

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

export default async function WikiHome() {
  const ctx = await requireRoute('/encyclopedie');
  const facets = await knowledgeFacets(getDeps().prisma);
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
        {total === 0 ? (
          <div className="card p-6">
            <p className="font-medium">L’encyclopédie est vide pour l’instant.</p>
            <p className="mt-1 text-sm text-dim">Un administrateur de l’encyclopédie doit lancer le premier import des données.</p>
          </div>
        ) : (
          <section aria-labelledby="wiki-cats" className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="wiki-cats" className="text-lg font-display font-medium">
                Parcourir par catégorie
              </h2>
              <p className="text-sm text-muted tabular-nums">{total.toLocaleString('fr-FR')} fiches publiées</p>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {TILES.map((t) => (
                <li key={t.kind}>
                  <Link href={`/encyclopedie/recherche?type=${t.kind}`} className="card block min-h-24 p-4 hover:border-line-strong">
                    <p className="font-medium">{t.label}</p>
                    <p className="mt-1 text-2xl tabular-nums">{count(t.kind).toLocaleString('fr-FR')}</p>
                    <p className="mt-1 text-xs text-muted">{t.text}</p>
                  </Link>
                </li>
              ))}
            </ul>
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
                    <Link
                      href={href!}
                      className="inline-flex min-h-11 items-center rounded-full border border-line bg-panel px-3 text-sm text-dim hover:text-fg lg:min-h-9"
                    >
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
                        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-panel px-3 text-sm text-dim hover:text-fg lg:min-h-9"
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
