/**
 * `npm run doctor` — diagnostic de mise en service. Lit la configuration (fichier .env à la racine, déjà chargé par npm),
 * interroge la base, Discord et le site, puis explique ce qui manque. N'écrit rien, ne modifie rien, n'affiche aucun secret.
 *
 * Options : --hors-ligne (ne contacte pas Discord) · --sans-site (ne sonde pas le site) · --site=<url>
 */
import { createPrisma } from '@robrun/db';
import { exitCode, formatReport, prismaDoctorDb, runDoctor, type DoctorDb } from '@robrun/core';

const args = process.argv.slice(2);
const siteArg = args.find((a) => a.startsWith('--site='))?.slice('--site='.length);

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  let prisma: ReturnType<typeof createPrisma> | undefined;
  let db: DoctorDb | null = null;
  if (url && /^postgres(ql)?:\/\//.test(url)) {
    prisma = createPrisma(url, { silent: true });
    db = prismaDoctorDb(prisma);
  }
  try {
    const results = await runDoctor({
      env: process.env,
      db,
      skipDiscord: args.includes('--hors-ligne'),
      skipWeb: args.includes('--sans-site'),
      ...(siteArg ? { webUrl: siteArg } : {}),
    });
    process.stdout.write(`${formatReport(results)}\n`);
    process.exitCode = exitCode(results);
  } finally {
    await prisma?.$disconnect();
  }
}

main().catch(() => {
  // Aucun détail brut : une erreur de bibliothèque pourrait contenir une adresse ou un identifiant de connexion.
  process.stderr.write(
    'Le diagnostic a rencontré une erreur inattendue. Relancez-le ; si le problème persiste, vérifiez le fichier .env.\n',
  );
  process.exitCode = 2;
});
