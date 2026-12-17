/* Calibrage des seuils de la recherche sémantique sur les jeux DÉJÀ CONSOMMÉS (développement + n° 9) — jamais sur le jeu n° 10.
   Usage : DATABASE_URL=… node node_modules/tsx/dist/cli.mjs scripts/semantic-calibrate.ts */
import { resolve } from 'node:path';
import { createManagedEncoder, semanticConfigFromEnv, semanticRank } from '@robrun/core';
import { createWorkerLoader } from '@robrun/core/src/knowledge/semantic-process';
import { createPrisma } from '@robrun/db';
import { HELD_OUT_9 } from '../packages/core/benchmark/held-out-9';
import { BENCH_CASES, HELD_OUT_CASES, HELD_OUT_2 } from '../packages/core/benchmark/assistant-cases';

const DEV = [...BENCH_CASES, ...HELD_OUT_CASES, ...HELD_OUT_2, ...HELD_OUT_9];
async function main() {
  const cfg = semanticConfigFromEnv({ ASSISTANT_SEMANTIC: 'on' });
  const enc = createManagedEncoder(cfg, {
    loader: createWorkerLoader({ workerPath: resolve('packages/core/src/knowledge/semantic-worker.mjs'), model: cfg.model }),
  });
  const prisma = createPrisma(process.env.DATABASE_URL ?? '');
  const slugOf = new Map((await prisma.knowledgeEntry.findMany({ select: { id: true, slug: true } })).map((e) => [e.id, e.slug]));
  const zOf = (r: { similarity: number }[]) => {
    const v = r.map((x) => x.similarity);
    const m = v.reduce((a, b) => a + b, 0) / v.length;
    const sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) || 1;
    return (v[0]! - m) / sd;
  };
  const rows: { good: boolean; s1: number; s2: number; z: number; q: string }[] = [];
  for (const c of DEV) {
    if (c.turns.length !== 1 || !c.src?.length || (c.status ?? 'ANSWER') !== 'ANSWER') continue;
    const r = await semanticRank(prisma, enc, c.turns[0]!, 30);
    const top = r[0];
    if (!top) continue;
    rows.push({
      good: c.src.some((p) => (slugOf.get(top.entryId) ?? '').includes(p)),
      s1: top.similarity,
      s2: r[1]?.similarity ?? 0,
      z: zOf(r),
      q: c.turns[0]!,
    });
  }
  const refusals: { q: string; s1: number; z: number }[] = [];
  for (const c of DEV) {
    if (c.turns.length !== 1 || c.status !== 'NO_ANSWER') continue;
    const r = await semanticRank(prisma, enc, c.turns[0]!, 30);
    refusals.push({ q: c.turns[0]!, s1: r[0]?.similarity ?? 0, z: r.length ? zOf(r) : 0 });
  }
  console.log(`cas ANSWER avec source : ${rows.length} ; refus attendus : ${refusals.length}`);
  for (const zt of [2, 2.5, 3, 3.5, 4])
    for (const st of [0.8, 0.83, 0.85]) {
      const keep = rows.filter((r) => r.z >= zt && r.s1 >= st);
      const ok = keep.filter((r) => r.good).length;
      const ref = refusals.filter((r) => r.z >= zt && r.s1 >= st).length;
      console.log(
        `z>=${zt} s1>=${st}: retenus ${keep.length}/${rows.length} précision ${keep.length ? ((100 * ok) / keep.length).toFixed(0) : '-'} % ; refus passant ${ref}/${refusals.length}`,
      );
    }
  const bad = rows
    .filter((r) => !r.good)
    .sort((a, b) => b.s1 - a.s1)
    .slice(0, 8);
  console.log(
    'mauvais top1 les plus sûrs :',
    bad.map((b) => `${b.s1.toFixed(3)} « ${b.q.slice(0, 50)} »`),
  );
  console.log(
    'refus les plus proches :',
    refusals
      .sort((a, b) => b.s1 - a.s1)
      .slice(0, 6)
      .map((r) => `${r.s1.toFixed(3)} « ${r.q.slice(0, 50)} »`),
  );
  await enc.shutdown();
  await prisma.$disconnect();
}
void main();
