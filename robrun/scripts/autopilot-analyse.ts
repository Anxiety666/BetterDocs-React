/**
 * Analyse SMART AUTOPILOT d'un serveur Discord — LECTURE SEULE (aucune écriture, ni sur Discord, ni en base).
 *
 *   npx tsx scripts/autopilot-analyse.ts [--mode=ESSENTIAL|BALANCED|COMPLETE] [--json] [--sortie=rapport.md]
 *
 * Variables d'environnement (à définir vous-même dans votre terminal, jamais dans un fichier du dépôt) :
 *   DISCORD_BOT_TOKEN  jeton du bot (lecture seule : il suffit qu'il soit membre du serveur)
 *   DISCORD_GUILD_ID   identifiant du serveur à analyser
 * Voir docs/GUIDE-ANALYSE-LECTURE-SEULE-13-7-7.md.
 */
import { writeFileSync } from 'node:fs';
import { AUTOPILOT_MODES, DiscordClient, analyzeServerReadOnly, type AutopilotMode, type InstallPlan } from '@robrun/core';

const arg = (n: string) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const stop = (m: string): never => {
  console.error(`Arrêt : ${m}`);
  process.exit(1);
};

/** Retire les caractères de contrôle et de direction (noms de salon ou de rôle venant de Discord). */
const clean = (t: string): string =>
  [...t]
    .filter((ch) => {
      const c = ch.codePointAt(0)!;
      return !(
        c < 32 ||
        (c >= 0x7f && c <= 0x9f) ||
        (c >= 0x200b && c <= 0x200f) ||
        (c >= 0x202a && c <= 0x202e) ||
        (c >= 0x2066 && c <= 0x2069)
      );
    })
    .join('');

export function renderReport(plan: InstallPlan, guild: { channels: number; roles: number }): string {
  const L: string[] = [];
  L.push('# Analyse SMART AUTOPILOT (lecture seule)', '');
  L.push(`Mode : ${plan.mode} · salons lus : ${guild.channels} · rôles lus : ${guild.roles}`, '');
  L.push('**Rien n’a été créé, modifié ni envoyé.** Ceci est un aperçu de ce que ferait l’installation.', '');
  L.push(
    `## Résumé\n- Salons à créer : ${plan.totals.createChannels} (catégories : ${plan.totals.createCategories})\n- Salons existants réutilisés : ${plan.totals.reused}\n- Automatisations prêtes : ${plan.totals.ready} · bloquées : ${plan.totals.blocked} · à décider : ${plan.totals.decision}`,
    '',
  );
  L.push('## Emplacements');
  for (const s of plan.slots)
    L.push(`- ${s.name} — ${s.action}${s.reasons.length ? ` (${s.reasons.join(' ; ')})` : ''} · automatisations : ${s.automations.length}`);
  L.push('', '## Automatisations');
  for (const a of plan.automations) L.push(`- ${a.label} — ${a.state} · ${a.frequency} · ${a.why}`);
  L.push('', '## Volume de publications prévu');
  L.push(
    `${plan.volume.totalScheduledPerDay} message(s) programmé(s) par jour, jusqu’à ${plan.volume.totalAlertsMaxPerDay} alerte(s) par jour.`,
  );
  for (const w of plan.volume.warnings) L.push(`- ${w}`);
  if (plan.ignored.length) L.push('', '## Choix ignorés', ...plan.ignored.map((i) => `- ${i}`));
  L.push(
    '',
    'Limite : sans base de données, les rôles autorisés des salons réservés et les automatisations déjà configurées sont inconnus.',
  );
  return L.flatMap((l) => l.split('\n'))
    .map(clean)
    .join('\n');
}

async function main(): Promise<void> {
  const guildId = process.env.DISCORD_GUILD_ID ?? '';
  const botToken = process.env.DISCORD_BOT_TOKEN ?? '';
  if (!/^\d{17,20}$/.test(guildId)) stop('DISCORD_GUILD_ID est absent ou invalide.');
  if (botToken.length < 30) stop('DISCORD_BOT_TOKEN est absent.');
  const mode = (arg('mode') ?? 'BALANCED') as AutopilotMode;
  if (!(AUTOPILOT_MODES as readonly string[]).includes(mode)) stop(`mode inconnu (${AUTOPILOT_MODES.join(', ')}).`);
  const apiBase = process.env.DISCORD_API_BASE_URL ?? 'https://discord.com/api/v10';
  if (!/^https:\/\/discord\.com\/api(\/v\d+)?\/?$/u.test(apiBase))
    stop('DISCORD_API_BASE_URL doit être https://discord.com/api : le jeton ne sera jamais envoyé ailleurs.');
  const discord = new DiscordClient({
    apiBase,
    botToken,
    maxWaitMs: 30_000,
    timeoutMs: 15_000,
  });
  const r = await analyzeServerReadOnly(discord, guildId, mode);
  const out = process.argv.includes('--json') ? JSON.stringify(r, null, 2) : renderReport(r.plan, r.guild);
  const file = arg('sortie');
  if (file) {
    writeFileSync(file, out);
    console.log(`Rapport écrit : ${file} (lecture seule, aucune modification).`);
  } else console.log(out);
}

if (process.argv[1]?.endsWith('autopilot-analyse.ts')) void main();
