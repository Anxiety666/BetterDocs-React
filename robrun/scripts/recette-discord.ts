/**
 * RECETTE DISCORD — vérifier le centre Discord sur un VRAI serveur de TEST depuis votre PC (jamais sur le serveur principal).
 *
 *   npm run recette:discord -- diagnostic [--json]          lecture seule : jeton, serveur, droits, intents, liaison bot, tables, salons
 *   npm run recette:discord -- envoyer-test <idSalon>       envoie UN message de test inoffensif (confirmations obligatoires)
 *   npm run recette:discord -- nettoyer                     supprime les messages de test envoyés par ce script (les siens seulement)
 *
 * « diagnostic » ne publie rien et n'affiche jamais le jeton. « envoyer-test » exige : RECETTE_AUTORISE_ENVOI=OUI, serveur différent du
 * `.env` principal, les 4 derniers chiffres du serveur de test retapés, la phrase `ENVOYER TEST`, et une base dont le nom contient « test ».
 * Les identifiants des messages de test sont conservés dans `recette-logs/messages-test.json` (identifiants seulement) pour « nettoyer ».
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { DiscordClient, runCenterDiagnostic } from '@robrun/core';
import { createPrisma } from '@robrun/db';

const args = process.argv.slice(2);
const [command = 'aide', target = ''] = args.filter((a) => !a.startsWith('--'));
const flag = (n: string) => args.includes(`--${n}`);
const LOG = path.resolve(process.cwd(), 'recette-logs', 'messages-test.json');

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
  console.error(`\n[REFUS] ${message}\nRien n'a été envoyé ni modifié.\n`);
  process.exit(1);
}

interface Sent {
  channelId: string;
  messageId: string;
  at: string;
}
const readSent = (): Sent[] => {
  try {
    return JSON.parse(fs.readFileSync(LOG, 'utf8')) as Sent[];
  } catch {
    return [];
  }
};

async function main(): Promise<void> {
  if (!['diagnostic', 'envoyer-test', 'nettoyer'].includes(command)) {
    console.log('Usage : diagnostic [--json] | envoyer-test <idSalon> | nettoyer');
    return;
  }
  const databaseUrl = process.env.DATABASE_URL ?? '';
  if (!/test/i.test(databaseUrl.split('/').pop() ?? '')) stop('DATABASE_URL doit viser une base dont le nom contient « test ».');
  if (process.env.NODE_ENV === 'production') stop('Interdit en production.');
  const guildId = process.env.DISCORD_GUILD_ID ?? '';
  const botToken = process.env.DISCORD_BOT_TOKEN ?? '';
  if (!/^\d{17,20}$/.test(guildId)) stop('DISCORD_GUILD_ID (serveur de TEST) est absent ou invalide dans l’environnement.');
  if (!botToken) stop('DISCORD_BOT_TOKEN (bot de TEST) est absent de l’environnement.');
  const main = envFile(path.resolve(process.cwd(), '.env'));
  if (main.DISCORD_GUILD_ID === guildId) stop('Ce serveur est celui de votre .env principal : jamais pour la recette.');

  const discord = new DiscordClient({
    apiBase: process.env.DISCORD_API_BASE_URL ?? 'https://discord.com/api/v10',
    botToken,
    maxWaitMs: 30_000,
    timeoutMs: 15_000,
  });

  if (command === 'diagnostic') {
    const adminId = (process.env.ADMIN_DISCORD_USER_IDS ?? process.env.ADMIN_DISCORD_USER_ID ?? '').split(',')[0]?.trim() ?? '';
    if (!/^\d{17,20}$/.test(adminId)) stop('ADMIN_DISCORD_USER_IDS doit contenir votre identifiant Discord (administrateur principal).');
    const prisma = createPrisma(databaseUrl, { silent: true });
    try {
      const report = await runCenterDiagnostic(
        { prisma, discord, guildId, now: () => new Date() },
        { userId: 'recette-cli', discordId: adminId, username: 'recette (ligne de commande)' },
        { send: true },
      );
      if (flag('json')) {
        console.log(JSON.stringify(report, null, 2));
        return;
      }
      const mark = { ok: '[OK]     ', warn: '[A VOIR] ', fail: '[BLOQUANT]', unknown: '[INCONNU] ' } as const;
      console.log(`\nDiagnostic du centre Discord — serveur …${guildId.slice(-4)} — ${report.generatedAt}\n`);
      for (const c of report.checks) {
        console.log(`${mark[c.status]} ${c.label} : ${c.detail}`);
        if (c.help && c.status !== 'ok') {
          console.log(`           Ce qui ne marche pas : ${c.help.what}`);
          console.log(`           Pourquoi            : ${c.help.why}`);
          console.log(`           Comment corriger    : ${c.help.how}`);
        }
      }
      const blocked = report.channels.filter((c) => !c.canSend);
      console.log(`\nSalons où l’envoi est possible : ${report.channels.length - blocked.length} / ${report.channels.length}`);
      for (const c of blocked) console.log(`  - #${c.name} : ${c.reasons.join(' ; ')}`);
      console.log(`\n${report.healthy ? 'Aucun point bloquant.' : 'Des points bloquants subsistent (voir ci-dessus).'}`);
      console.log('Non vérifiable ici :\n  - ' + report.notVerifiable.join('\n  - '));
      process.exitCode = report.healthy ? 0 : 2;
    } finally {
      await prisma.$disconnect();
    }
    return;
  }

  if (command === 'envoyer-test') {
    if (!/^\d{17,20}$/.test(target)) stop('Indiquez l’identifiant du salon de TEST : envoyer-test <idSalon>.');
    if (!flag('envoyer')) {
      console.log(`Simulation : un message de test serait envoyé dans le salon ${target}. Ajoutez --envoyer pour l’envoyer réellement.`);
      return;
    }
    if (process.env.RECETTE_AUTORISE_ENVOI !== 'OUI') stop('RECETTE_AUTORISE_ENVOI=OUI est requis pour envoyer.');
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const tail = (await rl.question(`Tapez les 4 derniers chiffres du serveur de TEST (${guildId.slice(-4)}) : `)).trim();
    if (tail !== guildId.slice(-4)) stop('Confirmation du serveur incorrecte.');
    const phrase = (await rl.question('Tapez exactement « ENVOYER TEST » pour confirmer : ')).trim();
    rl.close();
    if (phrase !== 'ENVOYER TEST') stop('Phrase de confirmation incorrecte.');
    const channel = await discord.getChannel(target);
    if (!channel) stop('Ce salon n’existe pas (ou le bot ne le voit pas).');
    const sent = await discord.createMessage(
      target,
      {
        content: 'Test de recette EL ZOBIUM : message inoffensif envoyé depuis la ligne de commande. Il sera supprimé par « nettoyer ».',
        embeds: [],
        allowed_mentions: { parse: [], roles: [] },
      },
      `recette-${Date.now().toString(36)}`,
    );
    fs.mkdirSync(path.dirname(LOG), { recursive: true });
    fs.writeFileSync(
      LOG,
      JSON.stringify([...readSent(), { channelId: target, messageId: sent.id, at: new Date().toISOString() }], null, 2),
    );
    console.log(`\nMessage envoyé (identifiant ${sent.id}). Regardez le salon sur Discord, puis lancez « nettoyer ».`);
    return;
  }

  // nettoyer : uniquement les messages que CE script a envoyés.
  const list = readSent();
  if (list.length === 0) {
    console.log('Aucun message de test à nettoyer.');
    return;
  }
  const left: Sent[] = [];
  for (const s of list) {
    try {
      await discord.deleteMessage(s.channelId, s.messageId, 'Nettoyage de la recette');
      console.log(`Supprimé : ${s.messageId}`);
    } catch {
      console.log(`Non supprimé (déjà absent ou droit manquant) : ${s.messageId}`);
      left.push(s);
    }
  }
  fs.writeFileSync(LOG, JSON.stringify(left, null, 2));
}

void main();
