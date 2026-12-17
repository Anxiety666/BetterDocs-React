/* Jeu indépendant n° 14 : classe chaque réponse (correcte / partielle / incorrecte / clarification pertinente / refus justifié). Lecture seule.
   Usage : DATABASE_URL=… node node_modules/tsx/dist/cli.mjs scripts/assistant-held-out-14.ts [--json] */
import { resolve } from 'node:path';
import { createPrisma } from '@robrun/db';
import { createManagedEncoder, semanticConfigFromEnv } from '@robrun/core';
import { createWorkerLoader } from '@robrun/core/src/knowledge/semantic-process';
import { askAssistant, converse, type AssistantContext } from '@robrun/core';
import { HELD_OUT_14 } from '../packages/core/benchmark/held-out-14';

type Cls = 'correcte' | 'partielle' | 'incorrecte' | 'clarification pertinente' | 'refus justifié';

async function main() {
  const prisma = createPrisma(process.env.DATABASE_URL!);
  const sem = process.argv.includes('--semantique');
  const cfg = semanticConfigFromEnv({ ASSISTANT_SEMANTIC: 'on' });
  const enc = sem
    ? createManagedEncoder(cfg, {
        loader: createWorkerLoader({ workerPath: resolve('packages/core/src/knowledge/semantic-worker.mjs'), model: cfg.model }),
      })
    : null;
  const rows: { sem: string; id: string; cat: string; q: string; want: string; got: string; cls: Cls; slugs: string[] }[] = [];
  for (const c of HELD_OUT_14) {
    let ctx: AssistantContext = {};
    let last = null as Awaited<ReturnType<typeof askAssistant>> | null;
    for (const q of c.turns) {
      const deps = { prisma, now: () => new Date(), semantic: enc };
      // --conversation : orchestrateur 13.2.1 (sans modèle de langage) ; sinon moteur seul (référence du premier passage).
      last = process.argv.includes('--conversation')
        ? await converse(deps, q, ctx, { userKey: 'u:bench', allowLlm: false, sendPrefs: false })
        : await askAssistant(deps, q, ctx);
      ctx = last.context;
    }
    const a = last!;
    const want = c.status ?? 'ANSWER';
    const slugs = a.sources.map((s) => s.slug);
    let cls: Cls;
    if (want === 'ANSWER') {
      const ctxOk =
        process.argv.includes('--ctx') &&
        c.ctx !== undefined &&
        Object.entries(c.ctx).every(([k, v]) => JSON.stringify((a.context as Record<string, unknown>)[k]) === JSON.stringify(v));
      if (a.status === 'ANSWER') cls = ctxOk || slugs.some((s) => (c.src ?? []).some((p) => s.includes(p))) ? 'correcte' : 'partielle';
      else cls = 'incorrecte';
    } else if (want === 'CLARIFY')
      cls = a.status === 'CLARIFY' ? 'clarification pertinente' : a.status === 'NO_ANSWER' ? 'partielle' : 'incorrecte';
    else cls = a.status === 'NO_ANSWER' ? 'refus justifié' : a.status === 'CLARIFY' ? 'partielle' : 'incorrecte';
    rows.push({
      sem: a.semantic ? `${a.semantic.mode}:${a.semantic.similarity}` : '',
      id: c.id,
      cat: c.category,
      q: c.turns.join(' → '),
      want,
      got: a.status,
      cls,
      slugs,
    });
  }
  await enc?.shutdown();
  await prisma.$disconnect();
  const count = (k: Cls) => rows.filter((r) => r.cls === k).length;
  const good = rows.filter((r) => ['correcte', 'clarification pertinente', 'refus justifié'].includes(r.cls)).length;
  console.log(`Total ${rows.length} ; acceptables ${good} (${((100 * good) / rows.length).toFixed(1)} %)`);
  for (const k of ['correcte', 'partielle', 'incorrecte', 'clarification pertinente', 'refus justifié'] as Cls[])
    console.log(`${k}: ${count(k)}`);
  const cats = [...new Set(rows.map((r) => r.cat))];
  for (const k of cats) {
    const rs = rows.filter((r) => r.cat === k);
    const g = rs.filter((r) => ['correcte', 'clarification pertinente', 'refus justifié'].includes(r.cls)).length;
    console.log(`| ${k} | ${g}/${rs.length} |`);
  }
  console.log('--- hors correct ---');
  for (const r of rows.filter((x) => !['correcte', 'clarification pertinente', 'refus justifié'].includes(x.cls)))
    console.log(
      `${r.id} [${r.cls}]${r.sem ? ' {' + r.sem + '}' : ''} « ${r.q} » attendu ${r.want}, obtenu ${r.got}${r.slugs.length ? ` (${r.slugs.slice(0, 3).join(', ')})` : ''}`,
    );
}
void main();
