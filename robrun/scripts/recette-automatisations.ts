/**
 * RECETTE — tests d'automatisations RÉELLES, avec confirmation avant tout envoi.
 *
 *   npm run recette:automatisations -- liste                    état des 26 automatisations (lecture seule)
 *   npm run recette:automatisations -- apercu <clé|toutes>      message d'EXEMPLE aux valeurs fictives (hors ligne, rien n'est envoyé)
 *   npm run recette:automatisations -- tester <clé> --envoyer   envoie le message d'EXEMPLE (fictif) dans le salon configuré
 *   npm run recette:automatisations -- executer <clé> --envoyer envoie le VRAI message (données de la base de recette)
 *
 * Garde-fous (tous obligatoires pour « tester » et « executer ») :
 *   1. l'option explicite `--envoyer` (sans elle, le script décrit seulement ce qu'il ferait) ;
 *   2. la variable d'environnement `RECETTE_AUTORISE_ENVOI=OUI` ;
 *   3. un serveur Discord identifié (`DISCORD_GUILD_ID`) différent de celui du fichier `.env` principal, et les 4 derniers chiffres retapés ;
 *   4. la phrase exacte `ENVOYER <clé>` retapée ;
 *   5. un salon DÉJÀ choisi pour l'automatisation dans le site (jamais un salon passé en argument) ;
 *   6. base dont le nom contient « test » ; refus si NODE_ENV=production.
 * Les contrôles de confidentialité du salon, de droits du bot et d'anti-spam du moteur s'appliquent ensuite comme pour un envoi planifié.
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import {
  AUTOMATIONS,
  DiscordClient,
  brandFromSettings,
  createBrandCache,
  getAutomationConfig,
  getSiteSettings,
  previewOf,
  runAutomationNow,
  sendAutomationTest,
} from '@robrun/core';
import { createPrisma } from '@robrun/db';

const args = process.argv.slice(2);
const [command = 'aide', target = ''] = args.filter((a) => !a.startsWith('--'));
const flag = (n: string) => args.includes(`--${n}`);

function envFile(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#')) out[m[1]!] = m[2]!.replace(/^["']|["']$/g, '');
  }
  return out;
}

function stop(message: string): never {
  console.error(`\n[REFUS] ${message}\nRien n'a été envoyé.\n`);
  process.exit(1);
}

async function main(): Promise<void> {
  if (command === 'apercu') {
    const keys = target === 'toutes' || !target ? AUTOMATIONS.map((a) => a.key) : [target];
    for (const key of keys) {
      const p = previewOf(key, 'EL ZOBIUM');
      if (!p) stop(`Automatisation inconnue : ${key}`);
      console.log(`\n=== ${key} ===\n${p.title}\n${p.description}`);
      for (const f of p.fields) console.log(`  • ${f.name} : ${f.value}`);
    }
    console.log('\nAperçus fictifs : aucun appel réseau, rien envoyé.');
    return;
  }

  const databaseUrl = process.env.DATABASE_URL ?? '';
  if (!/test/i.test(databaseUrl.split('/').pop() ?? '')) stop('DATABASE_URL doit viser une base dont le nom contient « test ».');
  if (process.env.NODE_ENV === 'production') stop('Interdit en production.');
  const prisma = createPrisma(databaseUrl, { silent: true });

  try {
    if (command === 'liste') {
      console.log('clé'.padEnd(26), 'groupe'.padEnd(9), 'état'.padEnd(11), 'salon');
      for (const a of AUTOMATIONS) {
        const cfg = await getAutomationConfig(prisma, a.key);
        console.log(
          a.key.padEnd(26),
          a.group.padEnd(9),
          (cfg?.enabled ? 'activée' : 'désactivée').padEnd(11),
          cfg?.channelId ? 'choisi' : '—',
        );
      }
      return;
    }

    if (command !== 'tester' && command !== 'executer') {
      console.log('Usage : liste | apercu <clé|toutes> | tester <clé> --envoyer | executer <clé> --envoyer');
      return;
    }
    const def = AUTOMATIONS.find((a) => a.key === target);
    if (!def) stop(`Automatisation inconnue : « ${target} » (voir « liste »).`);
    const cfg = await getAutomationConfig(prisma, def.key);
    if (!cfg?.channelId)
      stop('Aucun salon choisi pour cette automatisation : choisissez-le dans /admin/automatisation (jamais en argument).');

    const guildId = process.env.DISCORD_GUILD_ID ?? '';
    const botToken = process.env.DISCORD_BOT_TOKEN ?? '';
    if (!/^\d{17,20}$/.test(guildId) || !botToken)
      stop('DISCORD_GUILD_ID et DISCORD_BOT_TOKEN (serveur de TEST) sont requis dans l’environnement.');
    const main = envFile(path.resolve(process.cwd(), '.env'));
    if (main.DISCORD_GUILD_ID === guildId) stop('Ce serveur est celui de votre .env principal : jamais pour la recette.');

    const what = command === 'tester' ? 'message d’EXEMPLE (valeurs fictives)' : 'VRAI message (données de la base de recette)';
    console.log(
      `\nAutomatisation : ${def.label} (${def.key})\nAction         : ${what}\nServeur        : …${guildId.slice(-4)}\nSalon          : ${cfg.channelId}\n`,
    );
    if (!flag('envoyer')) {
      console.log('Simulation : ajoutez --envoyer (et RECETTE_AUTORISE_ENVOI=OUI) pour envoyer réellement. Rien n’a été envoyé.');
      return;
    }
    if (process.env.RECETTE_AUTORISE_ENVOI !== 'OUI') stop('RECETTE_AUTORISE_ENVOI=OUI est requis pour envoyer.');
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const tail = (await rl.question(`Tapez les 4 derniers chiffres du serveur de TEST (${guildId.slice(-4)}) : `)).trim();
    if (tail !== guildId.slice(-4)) stop('Confirmation du serveur incorrecte.');
    const phrase = (await rl.question(`Tapez exactement « ENVOYER ${def.key} » pour confirmer : `)).trim();
    rl.close();
    if (phrase !== `ENVOYER ${def.key}`) stop('Phrase de confirmation incorrecte.');

    const brand = createBrandCache(async () => brandFromSettings(await getSiteSettings(prisma)));
    await brand.refresh();
    const discord = new DiscordClient({
      getBrand: brand.get,
      apiBase: process.env.DISCORD_API_BASE_URL ?? 'https://discord.com/api/v10',
      botToken,
      maxWaitMs: 60_000,
      timeoutMs: 15_000,
    });
    const actor = { discordId: 'recette-cli', username: 'recette (ligne de commande)' };
    const env = { prisma, discord, guildId, now: () => new Date() };
    const result = command === 'tester' ? await sendAutomationTest(env, actor, def.key) : await runAutomationNow(env, actor, def.key);
    console.log(result.ok ? '\nRésultat : succès.' : `\nRésultat : refusé par le moteur (${result.code}).`);
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

void main();
