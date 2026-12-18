/* Banc n° 16 du compagnon du QG : classification déterministe des questions sur le clan (aucune base, aucun réseau, aucun LLM).
   Usage : node node_modules/tsx/dist/cli.mjs scripts/clan-benchmark-16.ts [--json] */
import { classifyClanQuestion } from '../packages/core/src/command/companion';
import { CLAN_HELD_OUT_16 } from '../packages/core/benchmark/clan-held-out-16';

const rows = CLAN_HELD_OUT_16.map((k) => {
  const r = classifyClanQuestion(k.q);
  const got = r.intent ?? (r.ambiguous.length ? 'AMBIGUOUS' : 'NONE');
  return { ...k, got, ok: got === k.expect };
});
const ok = rows.filter((r) => r.ok).length;
const byCat = new Map<string, { ok: number; n: number }>();
for (const r of rows) {
  const c = byCat.get(r.category) ?? { ok: 0, n: 0 };
  c.n++;
  if (r.ok) c.ok++;
  byCat.set(r.category, c);
}
if (process.argv.includes('--json')) console.log(JSON.stringify({ ok, total: rows.length, rows }, null, 2));
else {
  console.log(`Banc n° 16 : ${ok} / ${rows.length} (${((ok / rows.length) * 100).toFixed(1)} %)`);
  for (const [cat, v] of byCat) console.log(`  ${cat.padEnd(10)} ${v.ok} / ${v.n}`);
  for (const r of rows.filter((x) => !x.ok)) console.log(`  ÉCHEC ${r.id} [${r.category}] « ${r.q} » attendu ${r.expect}, obtenu ${r.got}`);
}
