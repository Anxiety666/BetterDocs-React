/**
 * Couverture visuelle du catalogue (phase 13.7), LECTURE SEULE :
 *   DATABASE_URL=postgresql://…/robrun_demo_test npx tsx scripts/visual-coverage-13-7.ts [--md=docs/COUVERTURE-VISUELLE-13-7.md]
 * Deux taux strictement séparés : illustration ORIGINALE de classe (génératrice IA) et image AUTHENTIQUE du jeu (validée + licence vérifiée).
 */
import { writeFileSync } from 'node:fs';
import { createPrisma } from '@robrun/db';
import { GLYPH_ART, glyphArtId, glyphKindOf } from '../apps/web/src/lib/glyph-kind';
import manifest from '../apps/web/src/lib/game-icons.manifest.json';

const url = process.env.DATABASE_URL ?? '';
if (!/test|demo/i.test(url)) throw new Error('DATABASE_URL (base de test ou de démonstration) requis.');
const db = createPrisma(url, { silent: true });
const available = new Set((manifest as { available: string[] }).available);

async function main(): Promise<void> {
  const rows = await db.knowledgeEntry.findMany({
    where: { kind: { in: ['WEAPON', 'ITEM', 'ARMOR', 'VEHICLE', 'KEY'] } },
    select: { slug: true, kind: true, category: true, data: true, nameEn: true },
  });
  const authentic = await db.gameAsset.count({ where: { imageStatus: 'VALIDATED', licenseStatus: 'VERIFIED' } }).catch(() => 0);

  interface Row {
    kind: string;
    glyph: string;
    art: string | null;
    slug: string;
  }
  const out: Row[] = rows.map((r) => {
    const type = (r.data as { type?: string } | null)?.type ?? null;
    const glyph = glyphKindOf(type, r.category);
    const art = glyphArtId(glyph, r.slug);
    return { kind: r.kind, glyph, art: art && available.has(art) ? art : null, slug: r.slug };
  });
  const total = out.length;
  const withArt = out.filter((o) => o.art).length;
  const byKind: Record<string, { n: number; art: number }> = {};
  for (const o of out) {
    const k = (byKind[o.kind] ??= { n: 0, art: 0 });
    k.n++;
    if (o.art) k.art++;
  }
  const byGlyph: Record<string, { n: number; art: number }> = {};
  for (const o of out) {
    const k = (byGlyph[o.glyph] ??= { n: 0, art: 0 });
    k.n++;
    if (o.art) k.art++;
  }
  const used = new Map<string, number>();
  for (const o of out) if (o.art) used.set(o.art, (used.get(o.art) ?? 0) + 1);
  const unusedArt = [...new Set(Object.values(GLYPH_ART).flat())].filter((a) => !used.has(a));
  const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)} %` : 'n.d.');

  const lines = [
    '# Couverture visuelle du catalogue (phases 13.7 et 13.7.1)',
    '',
    `Objets du catalogue lus : **${total}** (armes, objets, protections, véhicules, clés) ; **${used.size} illustrations distinctes** utilisées (plus grand groupe partageant la même image : ${Math.max(0, ...used.values())} objets).`,
    '',
    '| Type de visuel | Objets couverts | Taux |',
    '| --- | ---: | ---: |',
    `| Illustration originale de CLASSE (générée par IA, temporaire, jamais une image du jeu) | ${withArt} | ${pct(withArt, total)} |`,
    `| Image AUTHENTIQUE du jeu (validée, licence vérifiée) | ${authentic} | ${pct(authentic, total)} |`,
    `| Repli : silhouette au trait (aucune illustration) | ${total - withArt} | ${pct(total - withArt, total)} |`,
    '',
    '## Par type de fiche',
    '',
    '| Fiche | Objets | Avec illustration de classe | Taux |',
    '| --- | ---: | ---: | ---: |',
    ...Object.entries(byKind).map(([k, v]) => `| ${k} | ${v.n} | ${v.art} | ${pct(v.art, v.n)} |`),
    '',
    '## Par classe de silhouette',
    '',
    '| Classe | Objets | Illustrés | Taux |',
    '| --- | ---: | ---: | ---: |',
    ...Object.entries(byGlyph)
      .sort((a, b) => b[1].n - a[1].n)
      .map(([k, v]) => `| ${k} | ${v.n} | ${v.art} | ${pct(v.art, v.n)} |`),
    '',
    '## Illustrations utilisées (répartition)',
    '',
    ...[...used.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `- \`${k}\` : ${n} objet(s)`),
    '',
    `Illustrations de classe jamais choisies : ${unusedArt.length ? unusedArt.map((a) => `\`${a}\``).join(', ') : 'aucune'}.`,
    '',
    "_Méthode : `glyphKindOf(type, catégorie)` puis `glyphArtId(classe, identifiant)`, exactement comme le site. Les images authentiques restent à 0 tant qu'aucune autorisation écrite n'existe._",
  ];
  const md = lines.join('\n') + '\n';
  const jsonArg = process.argv.find((a) => a.startsWith('--json='));
  if (jsonArg) {
    // Usage détaillé par illustration (pour la bibliothèque graphique) : nombre d'objets, classes et quelques identifiants.
    const usage: Record<string, { count: number; classes: string[]; examples: string[] }> = {};
    for (const o of out) {
      if (!o.art) continue;
      const u = (usage[o.art] ??= { count: 0, classes: [], examples: [] });
      u.count++;
      if (!u.classes.includes(o.glyph)) u.classes.push(o.glyph);
      if (u.examples.length < 6) u.examples.push(o.slug);
    }
    writeFileSync(jsonArg.slice(7), JSON.stringify({ total, withArt, authentic, usage }, null, 2) + '\n');
  }
  const arg = process.argv.find((a) => a.startsWith('--md='));
  if (arg) writeFileSync(arg.slice(5), md);
  console.log(md);
  await db.$disconnect();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
