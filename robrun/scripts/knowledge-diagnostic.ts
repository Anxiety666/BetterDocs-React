/**
 * `npm run wiki:diagnostic` — diagnostic LECTURE SEULE de la base de connaissances (fiches publiées, passages indexés, dernier import,
 * recherche) puis les trois questions suggérées posées au moteur réel. À lancer avec le rôle restreint (celui du site et du bot) pour
 * vérifier ce que les membres voient réellement. Option --initialiser : lance l'initialisation automatique (idempotente, non destructive).
 */
import { createPrisma } from '@robrun/db';
import { askAssistant, ensureKnowledge, knowledgeDiagnostic } from '@robrun/core';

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
