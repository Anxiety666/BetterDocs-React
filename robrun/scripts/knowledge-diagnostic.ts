/**
 * `npm run wiki:diagnostic` — diagnostic LECTURE SEULE de la base de connaissances (fiches publiées, passages indexés, dernier import,
 * recherche) puis les trois questions suggérées posées au moteur réel. À lancer avec le rôle restreint (celui du site et du bot) pour
 * vérifier ce que les membres voient réellement. Options : --rapport (rapport complet : catégories, sources, importations, assistant, LIVE, Académie,
 * verdict), --json (avec --rapport), --question "…" (explique pourquoi une question trouve ou non des passages), --initialiser (initialisation
 * automatique, idempotente et non destructive : la SEULE option qui écrit).
 */
import { createPrisma } from '@robrun/db';
import { askAssistant, ensureKnowledge, explainSearch, knowledgeDiagnostic, knowledgeReport } from '@robrun/core';

const QUESTIONS = [
  'Quels sont les conseils pour débuter ?',
  'Quelle arme acheter avec 50 000 $ ?',
  'Comment échapper à la police dans ROB RUN ?',
];

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url || !/^postgres(ql)?:\/\//.test(url)) {
    process.stderr.write('DATABASE_URL est absent ou invalide.\n');
    process.exitCode = 1;
    return;
  }
  const prisma = createPrisma(url, { silent: true });
  try {
    if (process.argv.includes('--initialiser')) {
      const r = await ensureKnowledge({ prisma }, { metaForge: 'auto' });
      process.stdout.write(
        `Initialisation : MetaForge ${r.metaforge}, contenu rédigé +${r.editorial.created}/~${r.editorial.updated}, état ${r.state}\n`,
      );
    }
    const qi = process.argv.indexOf('--question');
    if (process.argv.includes('--rapport') || qi >= 0) {
      const r = await knowledgeReport(prisma);
      if (process.argv.includes('--json')) process.stdout.write(`${JSON.stringify(r, null, 2)}\n`);
      else {
        const k = r.knowledge;
        const out = [
          `ÉTAT : ${k.state} — ${k.published} fiches publiées (${k.drafts} brouillons/archives), ${k.chunks} passages indexés, ${k.relations} relations`,
          `Types : ${Object.entries(k.byKind)
            .map(([a, n]) => `${a}=${n}`)
            .join(' ')}${r.missingKinds.length ? `  | SANS FICHE : ${r.missingKinds.join(', ')}` : ''}`,
          `Fiabilité : ${Object.entries(r.reliability)
            .map(([a, n]) => `${a}=${n}`)
            .join(' ')}`,
          `Sources : ${r.sources.map((s) => `${s.publisher}=${s.count}`).join(' ') || 'aucune'}`,
          `Lacunes : sans source ${r.gaps.withoutSource}, sans résumé ${r.gaps.withoutSummary}, sans passage indexé ${r.gaps.withoutChunk}`,
          `Dernière importation : ${k.lastImportAt ?? 'jamais'} ; échecs sur 30 j : ${r.importFailures30d}`,
          ...r.imports
            .slice(0, 5)
            .map(
              (i) => `  · ${i.startedAt} ${i.source} ${i.status} +${i.created}/~${i.updated}${i.errorCode ? ` erreur ${i.errorCode}` : ''}`,
            ),
          `Assistant : site ${r.assistant.siteEnabled ? 'actif' : 'DÉSACTIVÉ'}, Discord ${r.assistant.discordEnabled ? 'actif' : 'DÉSACTIVÉ'} ; ${r.assistant.questions30d} réponse(s) non fiable(s) journalisée(s) sur 30 j`,
          `LIVE : ${r.live.runs} actualisation(s), dernière ${r.live.lastRunAt ?? 'jamais'} (${r.live.lastStatus ?? '—'}) ; ${r.live.pending} changement(s) à valider ; ${r.live.reverify} fiche(s) à revérifier`,
          `Académie : ${r.academy.published} module(s) publié(s) ${JSON.stringify(r.academy.byTrack)} ; ${r.academy.pendingContributions} proposition(s) en attente`,
          'VERDICT :',
          ...r.verdict.map((v) => `  ! ${v}`),
        ];
        process.stdout.write(`${out.join('\n')}\n`);
      }
      if (qi >= 0) {
        const e = await explainSearch(prisma, process.argv[qi + 1] ?? '');
        process.stdout.write(
          `\nQuestion : ${process.argv[qi + 1] ?? ''}\n  ${e.reason}\n${e.hits.map((h) => `  - ${h.slug} · ${h.heading} (${h.score ?? '?'})`).join('\n')}\n`,
        );
      }
      return;
    }
    const d = await knowledgeDiagnostic(prisma);
    process.stdout.write(
      `État : ${d.state} — ${d.published} fiches publiées, ${d.chunks} passages indexés, ${d.relations} relations\n` +
        `Dernier import : ${d.lastImportAt ?? 'jamais'} (MetaForge : ${d.lastImportMetaforge ?? '—'}) ; dernier MetaForge réussi : ${d.lastMetaforgeOkAt ?? 'jamais'}\n` +
        `Recherche : ${d.search.ok ? 'opérationnelle' : `EN ERREUR ${d.search.error ?? ''}`} (pg_trgm : ${String(d.search.trigramExtension)})\n` +
        `Par type : ${Object.entries(d.byKind)
          .map(([k, n]) => `${k}=${n}`)
          .join(' ')}\n`,
    );
    for (const m of d.messages) process.stdout.write(`! ${m}\n`);
    for (const q of QUESTIONS) {
      const a = await askAssistant({ prisma }, q, {});
      process.stdout.write(
        `\n« ${q} »\n  → ${a.status} · ${a.title} · ${a.sources.length} source(s) : ${a.sources
          .slice(0, 4)
          .map((s) => s.slug)
          .join(', ')}\n`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}
void main();
