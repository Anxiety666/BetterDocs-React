/**
 * `npm run assistant:benchmark` — évaluation de la pertinence de ZOBIUM INTELLIGENCE sur les données RÉELLES de la base
 * (DATABASE_URL). Lecture seule. Écrit le rapport dans docs/BENCHMARK-ASSISTANT.md (--ecrire) et affiche les échecs.
 * Ce n'est pas un test unitaire : chaque cas décrit ce qu'une bonne réponse contient ; les résultats sont publiés tels quels.
 */
import { writeFileSync } from 'node:fs';
import { createPrisma } from '@robrun/db';
import { askAssistant, type Answer, type AssistantContext } from '@robrun/core';
import {
  BENCH_CASES,
  HELD_OUT_CASES,
  HELD_OUT_2,
  HELD_OUT_3,
  HELD_OUT_4,
  HELD_OUT_5,
  HELD_OUT_6,
  HELD_OUT_7,
  HELD_OUT_8,
  type BenchCase,
} from '../packages/core/benchmark/assistant-cases';

const text = (a: Answer): string =>
  JSON.stringify([a.title, a.summary, a.sections, a.tables, a.clarify ?? '', a.warnings, a.assumptions]).toLowerCase();

interface Result {
  c: BenchCase;
  status: string;
  ok: boolean;
  wrong: boolean;
  srcHit: boolean | null;
  ctxOk: boolean | null;
  why: string[];
  ms: number[];
  sources: string[];
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL absent');
  const prisma = createPrisma(url, { silent: true });
  const results: Result[] = [];
  try {
    for (const c of [
      ...BENCH_CASES,
      ...HELD_OUT_CASES,
      ...HELD_OUT_2,
      ...HELD_OUT_3,
      ...HELD_OUT_4,
      ...HELD_OUT_5,
      ...HELD_OUT_6,
      ...HELD_OUT_7,
      ...HELD_OUT_8,
    ]) {
      let ctx: AssistantContext = {};
      let a: Answer | null = null;
      const ms: number[] = [];
      for (const q of c.turns) {
        const t0 = performance.now();
        a = await askAssistant({ prisma, now: () => new Date() }, q, ctx);
        ms.push(performance.now() - t0);
        ctx = a.context;
      }
      const last = a!;
      const want = c.status ?? 'ANSWER';
      const why: string[] = [];
      if (last.status !== want) why.push(`statut ${last.status} ≠ ${want}`);
      const slugs = last.sources.map((s) => s.slug);
      let srcHit: boolean | null = null;
      if (c.src && want === 'ANSWER') {
        srcHit = slugs.some((s) => c.src!.some((p) => s.includes(p)));
        if (!srcHit) why.push(`aucune source ne correspond à ${c.src.join('|')} (obtenu : ${slugs.slice(0, 4).join(', ') || 'aucune'})`);
      }
      const t = text(last);
      for (const p of c.txt ?? []) if (!t.includes(p.toLowerCase())) why.push(`texte sans « ${p} »`);
      for (const p of c.not ?? []) if (t.includes(p.toLowerCase())) why.push(`texte contient « ${p} »`);
      let ctxOk: boolean | null = null;
      if (c.ctx) {
        ctxOk =
          (c.ctx.budget === undefined || ctx.budget === c.ctx.budget) && (c.ctx.players === undefined || ctx.players === c.ctx.players);
        if (!ctxOk) why.push(`contexte ${JSON.stringify({ budget: ctx.budget, players: ctx.players })} ≠ ${JSON.stringify(c.ctx)}`);
      }
      const ok = why.length === 0;
      const wrong =
        last.status === 'ANSWER' && (want !== 'ANSWER' || srcHit === false || (c.not ?? []).some((p) => t.includes(p.toLowerCase())));
      results.push({ c, status: last.status, ok, wrong, srcHit, ctxOk, why, ms, sources: slugs });
    }
  } finally {
    await prisma.$disconnect();
  }

  const pct = (n: number, d: number) => (d === 0 ? 'n/a' : `${((100 * n) / d).toFixed(1)} % (${n}/${d})`);
  const all = results.length;
  const ok = results.filter((r) => r.ok).length;
  const wrong = results.filter((r) => r.wrong).length;
  const withSrc = results.filter((r) => r.srcHit !== null);
  const ctxCases = results.filter((r) => r.ctxOk !== null || r.c.category === 'contexte');
  const chain = results.filter((r) => r.c.turns.length > 1);
  const nonAnswer = results.filter((r) => (r.c.status ?? 'ANSWER') !== 'ANSWER');
  const lat = results.flatMap((r) => r.ms).sort((x, y) => x - y);
  const mean = lat.reduce((s, x) => s + x, 0) / lat.length;
  const p95 = lat[Math.min(lat.length - 1, Math.ceil(lat.length * 0.95) - 1)]!;
  const cats = [...new Set(results.map((r) => r.c.category))];
  const val = results.filter((r) => r.c.category === 'validation');
  const val2 = results.filter((r) => r.c.category === 'validation2');
  const val3 = results.filter((r) => r.c.category === 'validation3');
  const val4 = results.filter((r) => r.c.category === 'validation4');
  const val5 = results.filter((r) => r.c.category === 'validation5');
  const val6 = results.filter((r) => r.c.category.startsWith('v6-'));
  const dev = results.filter((r) => !r.c.category.startsWith('validation') && !r.c.category.startsWith('v6-'));
  const lines = [
    '# Benchmark de pertinence — ZOBIUM INTELLIGENCE (moteur `rules-v1`)',
    '',
    `Données : base réelle importée (fiches publiées). ${all} questions, ${lat.length} réponses mesurées (les conversations comptent chaque question).`,
    '',
    '| Mesure | Résultat |',
    '| --- | --- |',
    `| Réponses correctes (statut + contenu + sources) | ${pct(ok, all)} |`,
    `| Réponses incorrectes (réponse donnée alors qu'elle ne devait pas l'être, ou mauvaise source) | ${pct(wrong, all)} |`,
    `| Pertinence des sources sélectionnées | ${pct(withSrc.filter((r) => r.srcHit).length, withSrc.length)} |`,
    `| Contexte conservé (budget / joueurs attendus) | ${pct(ctxCases.filter((r) => r.ok).length, ctxCases.length)} |`,
    `| Conversations à plusieurs questions réussies | ${pct(chain.filter((r) => r.ok).length, chain.length)} |`,
    `| Gestion des questions sans réponse / ambiguës | ${pct(nonAnswer.filter((r) => r.ok).length, nonAnswer.length)} |`,
    `| Temps de réponse moyen | ${mean.toFixed(1)} ms |`,
    `| 95e percentile | ${p95.toFixed(1)} ms |`,
    '',
    '## Jeu de développement / jeu de validation',
    '',
    `- Développement (${dev.length} cas, ont servi à régler le moteur — score optimiste) : ${pct(dev.filter((r) => r.ok).length, dev.length)}`,
    `- **Validation (${val.length} cas ; 83,3 % au premier passage, puis corrigés : plus indépendant)** : ${pct(val.filter((r) => r.ok).length, val.length)}`,
    '',
    `- **Validation 2 (${val2.length} cas écrits après les corrections de la validation 1, jamais utilisés pour régler le moteur — estimation non biaisée)** : ${pct(val2.filter((r) => r.ok).length, val2.length)}`,
    '',
    `- **Validation 3 (phase 12.3, ${val3.length} cas inédits, premier passage 12.3 : voir §« Premier passage » ci-dessous)** : ${pct(val3.filter((r) => r.ok).length, val3.length)}`,
    '',
    `- **Validation 4 (phase 12.5, ${val4.length} cas inédits, écrits avant toute adaptation du moteur ; **premier passage, non retouché : 62,5 % (30/48)**, commit 0aeeb6d ; le score ci-contre est APRÈS corrections du moteur et n’est donc plus indépendant)** : ${pct(val4.filter((r) => r.ok).length, val4.length)}`,
    '',
    `- **Validation 5 (recherche 12.6, ${val5.length} cas inédits, écrits APRÈS l'enrichissement du contenu et AVANT toute adaptation du moteur ; **premier passage, non retouché : 79,2 % (19/24)**, dont 4 refus attendus que l'assistant a traités par des fiches qui disent justement « non documenté » ; le score ci-contre est APRÈS une correction (mots « investissement/investir ») et n'est donc plus indépendant)** : ${pct(val5.filter((r) => r.ok).length, val5.length)}`,
    '',
    `- **Validation 6 (phase 12.7, ${val6.length} cas inédits, écrits AVANT toute adaptation du moteur ; premier passage publié dans la section « Validation 6 » ci-dessous)** : ${pct(val6.filter((r) => r.ok).length, val6.length)}`,
    '',
    '## Par catégorie',
    '',
    '| Catégorie | Correctes |',
    '| --- | --- |',
    ...cats.map((k) => {
      const rs = results.filter((r) => r.c.category === k);
      return `| ${k} | ${pct(rs.filter((r) => r.ok).length, rs.length)} |`;
    }),
    '',
    '## Échecs (publiés tels quels)',
    '',
    ...(results.filter((r) => !r.ok).length === 0
      ? ['Aucun.']
      : results.filter((r) => !r.ok).map((r) => `- **${r.c.id}** (${r.c.category}) « ${r.c.turns.at(-1)} » : ${r.why.join(' ; ')}`)),
    '',
  ];
  process.stdout.write(`${lines.join('\n')}\n`);
  if (process.argv.includes('--ecrire')) writeFileSync(new URL('../docs/BENCHMARK-ASSISTANT.md', import.meta.url), `${lines.join('\n')}\n`);
}
main().catch((e: unknown) => {
  process.stderr.write(`Benchmark impossible : ${e instanceof Error ? e.message : 'erreur'}\n`);
  process.exitCode = 1;
});
