/**
 * Plan de changement de serveur Discord — LECTURE SEULE (aucune écriture, aucune migration).
 *
 *   npx tsx scripts/discord-migration-plan.ts [--mapping=correspondances.json] [--json]
 *
 * Fichier de correspondance facultatif : { "roles": { "<ancien id>": "<nouvel id>" }, "channels": { … } }.
 * Variables : DATABASE_URL (idéalement un rôle en lecture seule). Voir docs/CHANGEMENT-SERVEUR-DISCORD.md.
 */
import { readFileSync } from 'node:fs';
import { DISCORD_REF_SPECS, buildMigrationPlan, parseMapping, type RefCount } from '@robrun/core';
import { getPrisma } from '@robrun/db';

async function main(): Promise<void> {
  const arg = (n: string) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
  const mappingFile = arg('mapping');
  const mapping = mappingFile ? parseMapping(JSON.parse(readFileSync(mappingFile, 'utf8'))) : { roles: {}, channels: {} };
  const prisma = getPrisma();
  const counts: RefCount[] = [];
  for (const spec of DISCORD_REF_SPECS) {
    // Identifiants de table/colonne issus de la liste statique ci-dessus (jamais d'entrée externe).
    const col = `"${spec.column}"`;
    const from = `"${spec.table}"`;
    const sql = spec.array
      ? `SELECT v AS id, COUNT(*)::int AS n FROM ${from}, unnest(${col}) AS v GROUP BY v`
      : `SELECT ${col} AS id, COUNT(*)::int AS n FROM ${from} WHERE ${col} IS NOT NULL GROUP BY ${col}`;
    const rows = await prisma.$queryRawUnsafe<{ id: string; n: number }[]>(sql);
    counts.push({ spec, ids: new Map(rows.map((r) => [r.id, r.n])) });
  }
  const plan = buildMigrationPlan(counts, mapping);
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(plan, null, 2));
  } else {
    for (const l of plan) {
      const state = l.distinctIds === 0 ? 'vide' : `${l.mapped}/${l.distinctIds} faits correspondre`;
      console.log(`${l.table}.${l.column} [${l.kind}] : ${l.occurrences} occurrence(s), ${state}\n   → ${l.action}`);
      if (l.unmapped.length > 0 && mappingFile) console.log(`   sans correspondance : ${l.unmapped.join(', ')}`);
    }
    console.log('\nLecture seule : aucune donnée n’a été modifiée.');
  }
  await prisma.$disconnect();
}
void main();
