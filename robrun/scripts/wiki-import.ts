/**
 * `npm run wiki:import` — initialise / met à jour l'encyclopédie sans SQL manuel : MetaForge PUIS contenu rédigé.
 * Idempotent et non destructif : une fiche corrigée à la main n'est jamais écrasée (champs verrouillés), rien n'est supprimé.
 * Option : --hors-ligne (contenu rédigé seul, aucun appel réseau). Utilise DATABASE_URL ; n'affiche aucun secret.
 */
import { createPrisma } from '@robrun/db';
import { importEditorial, importMetaForge } from '@robrun/core';

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url || !/^postgres(ql)?:\/\//.test(url)) {
    process.stderr.write('DATABASE_URL est absent ou invalide.\n');
    process.exitCode = 1;
    return;
  }
  const prisma = createPrisma(url, { silent: true });
  const now = () => new Date();
  try {
    if (!process.argv.includes('--hors-ligne')) {
      const m = await importMetaForge({ prisma, now });
      process.stdout.write(
        `MetaForge : ${m.status} — ${m.created} créées, ${m.updated} mises à jour, ${m.unchanged} inchangées, ${m.protected} protégées\n`,
      );
    }
    const e = await importEditorial(prisma, now);
    process.stdout.write(
      `Contenu rédigé : ${e.created} créées, ${e.updated} mises à jour, ${e.unchanged} inchangées, ${e.protected} protégées\n`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(() => {
  process.stderr.write('L’import a échoué. Relancez-le (il est idempotent) ; vérifiez DATABASE_URL et le réseau.\n');
  process.exitCode = 1;
});
