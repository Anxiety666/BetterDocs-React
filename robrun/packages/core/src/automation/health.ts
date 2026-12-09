import type { PrismaClient } from '@robrun/db';
import { describeChannels, loadChannelContext, type ChannelContext } from '../announcements/discord-sync';
import type { DiscordClient } from '../discord/client';
import { ROBRUN_VERSION } from '../version';
import { resolveAutomationTarget } from './audience';
import { AUTOMATIONS, AUTOMATION_ERROR_LABELS } from './constants';
import { classifyDiscordFailure } from './diagnostic';
import { listAutomationConfigs } from './config';
import { configHashOf } from './waivers';

export interface HealthStep {
  id: 'bot' | 'guild' | 'roles' | 'channels' | 'member';
  label: string;
  ok: boolean;
  detail: string;
}
export interface AutomationHealth {
  key: string;
  label: string;
  enabled: boolean;
  channelId: string | null;
  channelName: string | null;
  /** `idle` = rien à vérifier (aucun salon) ; `error` = un envoi serait refusé ; `warning` = envoi possible, à surveiller. */
  status: 'ok' | 'warning' | 'error' | 'idle';
  detail: string;
}
export interface AutomationDiagnostic {
  guildId: string;
  webVersion: string;
  botVersion: string | null;
  botSeenAt: string | null;
  steps: HealthStep[];
  automations: AutomationHealth[];
}

const STEP_LABELS: Record<HealthStep['id'], string> = {
  bot: 'Jeton du bot accepté par Discord',
  guild: 'Serveur Discord accessible au bot',
  roles: 'Rôles du serveur lisibles',
  channels: 'Salons du serveur lisibles',
  member: 'Bot présent sur le serveur',
};

/**
 * Diagnostic en LECTURE SEULE : interroge Discord (jamais d'envoi), compare chaque salon enregistré au serveur configuré et dit, pour
 * chaque automatisation, si un envoi serait accepté — et sinon pourquoi. Aucun secret : identifiants publics (serveur, salons) seulement.
 */
export async function diagnoseAutomations(env: {
  prisma: PrismaClient;
  discord: DiscordClient;
  guildId: string;
  now: () => Date;
}): Promise<AutomationDiagnostic> {
  const steps: HealthStep[] = [];
  const run = async <T>(id: HealthStep['id'], fn: () => Promise<{ value: T; detail: string } | { fail: string }>): Promise<T | null> => {
    try {
      const r = await fn();
      if ('fail' in r) {
        steps.push({ id, label: STEP_LABELS[id], ok: false, detail: r.fail });
        return null;
      }
      steps.push({ id, label: STEP_LABELS[id], ok: true, detail: r.detail });
      return r.value;
    } catch (error) {
      const f = classifyDiscordFailure(error, 'context');
      steps.push({ id, label: STEP_LABELS[id], ok: false, detail: f?.detail ?? 'Erreur inattendue.' });
      return null;
    }
  };
  const bot = await run('bot', async () => {
    const u = await env.discord.getBotUser();
    return u
      ? { value: u, detail: `Bot « ${u.username} » (${u.id}).` }
      : { fail: 'Jeton refusé (401) : DISCORD_BOT_TOKEN invalide ou révoqué.' };
  });
  await run('guild', async () => {
    const g = await env.discord.getGuildInfo(env.guildId);
    return g
      ? { value: g, detail: `Serveur « ${g.name} » (${g.id}).` }
      : { fail: `Le serveur ${env.guildId} est introuvable ou le bot n’en est pas membre : vérifiez DISCORD_GUILD_ID (site ET bot).` };
  });
  await run('roles', async () => {
    const roles = await env.discord.getGuildRoles(env.guildId);
    return { value: roles, detail: `${roles.length} rôle(s).` };
  });
  const channels = await run('channels', async () => {
    const list = await env.discord.listGuildTextChannels(env.guildId);
    return { value: list, detail: `${list.length} salon(s) textuel(s) ou d’annonces.` };
  });
  if (bot) {
    await run('member', async () => {
      const m = await env.discord.getGuildMember(env.guildId, bot.id);
      return m ? { value: m, detail: `${m.roles.length} rôle(s) pour le bot.` } : { fail: 'Le bot n’est pas membre de ce serveur.' };
    });
  }

  let ctx: ChannelContext | null = null;
  if (bot && channels) {
    try {
      ctx = await loadChannelContext(env.discord, env.guildId);
    } catch {
      ctx = null;
    }
  }
  const choices = ctx ? new Map(describeChannels(ctx).map((c) => [c.id, c])) : null;
  const beat = await env.prisma.botHeartbeat.findUnique({ where: { id: 'bot' }, select: { version: true, beatAt: true } });
  const configs = await listAutomationConfigs(env.prisma);
  const automations: AutomationHealth[] = [];
  for (const def of AUTOMATIONS) {
    const cfg = configs.find((c) => c.key === def.key);
    const base = { key: def.key, label: def.label, enabled: cfg?.enabled ?? false, channelId: cfg?.channelId ?? null, channelName: null };
    if (!cfg?.channelId) {
      automations.push({ ...base, status: 'idle', detail: 'Aucun salon choisi.' });
      continue;
    }
    if (!ctx || !choices) {
      automations.push({
        ...base,
        status: 'error',
        detail: 'Vérification impossible : Discord n’a pas répondu (voir les étapes ci-dessus).',
      });
      continue;
    }
    const channel = choices.get(cfg.channelId);
    if (!channel) {
      automations.push({
        ...base,
        status: 'error',
        detail: `Le salon ${cfg.channelId} n’existe pas dans le serveur ${env.guildId} (supprimé, d’un autre serveur, ou ni textuel ni d’annonces) : un envoi renverrait « salon inconnu » (404).`,
      });
      continue;
    }
    const verdict = await resolveAutomationTarget(env.prisma, ctx, def, cfg, configHashOf(def.key, cfg), env.now());
    if (!verdict.ok) {
      automations.push({ ...base, channelName: channel.name, status: 'error', detail: `${AUTOMATION_ERROR_LABELS[verdict.code]}.` });
      continue;
    }
    automations.push({
      ...base,
      channelName: channel.name,
      status: verdict.warnings.length > 0 ? 'warning' : 'ok',
      detail: verdict.warnings.length > 0 ? 'Envoi accepté (salon non réservé : mode anonymisé ou autorisation active).' : 'Envoi accepté.',
    });
  }
  return {
    guildId: env.guildId,
    webVersion: ROBRUN_VERSION,
    botVersion: beat?.version ?? null,
    botSeenAt: beat?.beatAt.toISOString() ?? null,
    steps,
    automations,
  };
}
