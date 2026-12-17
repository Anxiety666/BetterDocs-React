/**
 * `npm run assets:sync` — catalogue central des ressources graphiques du jeu (phase 13.2.3).
 *   --inventaire  [--fichier=items.json] [--json=sortie.json]   inventaire seul, AUCUNE base : objets, catégories, variantes, doublons.
 *   --appliquer                                                  ajoute/met à jour le catalogue (DATABASE_URL) : jamais d'image, jamais de validation.
 * Source : API publique MetaForge (liste d'hôtes exacte, quota partagé), crédit « metaforge.app » obligatoire. Aucune image n'est téléchargée.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createPrisma } from '@robrun/db';
import { buildInventory, fetchItems, syncAssetCatalog, type RawCatalogItem } from '@robrun/core';

function arg(name: string): string | undefined {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : undefined;
}

async function loadItems(): Promise<RawCatalogItem[]> {
  const file = arg('fichier');
  if (file) {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as { items: RawCatalogItem[] };
    return raw.items;
  }
  return (await fetchItems()).items;
}

async function main(): Promise<void> {
  const items = await loadItems();
  const inv = buildInventory(items);
  const out = arg('json');
  if (out) writeFileSync(out, JSON.stringify(inv, null, 2));
  process.stdout.write(
    `Objets : ${inv.total} · avec identifiant d'icône : ${inv.withIconId} · clés d'icône partagées : ${inv.sharedIconIds.length} · noms identiques : ${inv.sameNameGroups.length} · familles Mk : ${inv.variantFamilies.length}\n`,
  );
  for (const [c, n] of Object.entries(inv.byCategory).sort((a, b) => b[1] - a[1])) process.stdout.write(`  ${c} : ${n}\n`);
  if (!process.argv.includes('--appliquer')) return;
  const url = process.env.DATABASE_URL;
  if (!url || !/^postgres(ql)?:\/\//.test(url)) {
    process.stderr.write('DATABASE_URL est absent ou invalide.\n');
    process.exitCode = 1;
    return;
  }
  const prisma = createPrisma(url, { silent: true });
  try {
    const r = await syncAssetCatalog(prisma, items);
    process.stdout.write(
      `Catalogue : ${r.created} créés, ${r.updated} mis à jour, ${r.unchanged} inchangés, ${r.missingFromSource} absents de la source\n`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(() => {
  process.stderr.write('La synchronisation a échoué (réseau, quota ou données). Rien n’a été supprimé.\n');
  process.exitCode = 1;
});
