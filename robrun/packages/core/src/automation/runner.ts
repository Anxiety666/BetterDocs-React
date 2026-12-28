import { randomBytes } from 'node:crypto';
import { AUTOMATION_GROUP_ICON, bannerImage, iconThumbnail, type DiscordBanner } from '../discord/icon-thumb';
import type { PrismaClient } from '@robrun/db';
import { loadChannelContext, type ChannelContext } from '../announcements/discord-sync';
import { writeAudit } from '../audit';
import { DiscordApiError, DiscordUnavailableError, type DiscordClient } from '../discord/client';
import type { Logger } from '../logger';
import type { DiscordMessageBody } from '../discord/types';
import { resolveAutomationTarget } from './audience';
import { applyCustomization, buildCustomSample, occurrenceAllowed } from './customize';
import { configHashOf, hashOfConfig } from './waivers';
import { getAutomationConfig, listAutomationConfigs, type AutomationConfigView } from './config';
import { applyWorkshopText, applyWorkshopVisuals } from './workshop';
import { evaluateConditions, getSmart, inQuietHours, isRunnable, listSmart, quietEndsAt, recordRunOutcome } from './smart';
import {
  AUTOMATIONS,
  getAutomation,
  MANUAL_WINDOW_MS,
  MAX_ATTEMPTS,
  MAX_MESSAGES_PER_CHANNEL_PER_HOUR,
  type AutomationDef,
  type AutomationError,
} from './constants';
import { classifyDiscordFailure, type DiagStep } from './diagnostic';
import { CENTER_ANNOUNCEMENT_KEY, announcementIdOfRunKey, publishCenterAnnouncement } from './center-announcement';
import { AUTOMATION_MARKER_PREFIX, withMarker } from './message';
import { BUILDERS, type BuildResult } from './reports';
import { presetLinkOf } from './presets';
import { latestOccurrence, MS, runKeyFor } from './schedule';

export interface AutomationEnv {
  prisma: PrismaClient;
  discord: DiscordClient;
  guildId: string;
  now: () => Date;
  logger?: Pick<Logger, 'info' | 'warn' | 'error'>;
  /** Créneaux déjà évalués (automatisations « à intervalle ») : évite de relire la base à chaque tour pour rien. */
  evaluatedSlots?: Map<string, number>;
  /** Adresse publique du site : ajoute un bouton de lien vers la page utile (jamais en diffusion anonymisée). */
  siteUrl?: string;
  /** Administrateurs principaux (environnement) : nécessaires pour revérifier l'auteur d'une annonce programmée. */
  ownerDiscordIds?: readonly string[];
}

/** Bouton de lien vers la page du site utile à ce message (adresse http(s) du site uniquement). */
export function withSiteButton(
  body: DiscordMessageBody,
  siteUrl: string | undefined,
  link: { path: string; label: string } | null,
  iconId?: string,
  banner?: DiscordBanner,
): DiscordMessageBody {
  if (!siteUrl || !link || !/^https?:\/\//.test(siteUrl)) return body;
  const url = `${siteUrl.replace(/\/+$/, '')}${link.path}`;
  if (url.length > 512) return body;
  const withButton = { ...body, components: [{ type: 1, components: [{ type: 2, style: 5, label: link.label.slice(0, 80), url }] }] };
  // Phase 13.6.1 : vignette d'icône d'univers (https seulement, jamais en mode anonymisé : ce chemin n'est pas pris alors).
  const thumb = iconId ? iconThumbnail(siteUrl, iconId) : null;
  const first = withButton.embeds[0] as Record<string, unknown> | undefined;
  if (!first) return withButton;
  // Phase 13.6.1 : bannière illustrée des rapports récurrents (https seulement ; jamais écrasée si l'embed a déjà une image).
  const image = banner && !first.image ? bannerImage(siteUrl, banner) : null;
  const addThumb = thumb && !first.thumbnail ? { thumbnail: thumb } : {};
  if (!image && !Object.keys(addThumb).length) return withButton;
  return { ...withButton, embeds: [{ ...first, ...addThumb, ...(image ? { image } : {}) }, ...withButton.embeds.slice(1)] };
}

/** 13.7 : rapports de cadence mensuelle (bannière « rapport mensuel »), les autres reçoivent la bannière hebdomadaire. */
export const MONTHLY_REPORT_KEYS: ReadonlySet<string> = new Set(['staff_report']);

/** 13.7 : bannière d'une automatisation (décoration seule) ; `undefined` = aucune. */
export function bannerForAutomation(key: string): DiscordBanner | undefined {
  // Phase 13.7.7 : bannières SMART AUTOPILOT (décoration seule).
  if (key === 'tech_bot_report' || key === 'tech_bot') return 'etat-bot';
  if (key === 'tech_sync' || key === 'tech_finance_failures') return 'alertes';
  if (key === 'leaderboard_weekly' || key === 'leaderboard_monthly') return 'classements';
  if (key === 'community_poll') return 'sondages';
  if (key === 'community_tickets_summary' || key === 'community_recruitment_review' || key === 'clan_monthly_report') return 'bilans';
  if (key === 'goals_report') return 'objectif-atteint';
  if (key === 'top_contributors') return 'classement';
  if (!REPORT_BANNER_KEYS.has(key)) return undefined;
  return MONTHLY_REPORT_KEYS.has(key) ? 'rapport-mensuel' : 'rapport-hebdo';
}

/** Rapports récurrents qui reçoivent la bannière « rapport » (décoration seule, aucune donnée). */
export const REPORT_BANNER_KEYS: ReadonlySet<string> = new Set([
  'finance_weekly',
  'staff_report',
  'events_digest',
  'events_attendance_summary',
  'game_summary',
]);

const LOCK_MS = 120_000;
const backoffMs = (attempts: number) => Math.min(30_000 * 2 ** Math.max(0, attempts - 1), 15 * 60_000);

async function siteName(prisma: PrismaClient): Promise<string> {
  const site = await prisma.siteSettings.findUnique({ where: { id: 'site' }, select: { displayName: true } });
  return site?.displayName ?? 'ROB RUN';
}

// ------------------------------------------------------------------------------------------------------------ planification

/**
 * Crée les exécutions dues. Idempotent et reprenable : la clé d'exécution (automatisation + instant planifié) est unique en base,
 * un redémarrage ou deux instances ne produisent jamais deux exécutions. Une occurrence antérieure à l'activation n'est jamais
 * rattrapée ; une occurrence plus ancienne que le retard toléré est enregistrée « manquée » et n'envoie rien.
 */
export async function planAutomationRuns(env: AutomationEnv): Promise<{ planned: number }> {
  const now = env.now();
  const configs = await listAutomationConfigs(env.prisma);
  const smartByKey = await listSmart(env.prisma);
  let planned = 0;
  for (const cfg of configs) {
    const def = getAutomation(cfg.key);
    if (!def || !cfg.enabled || !cfg.channelId || !cfg.enabledSince) continue;
    // SMART : archivée ou arrêtée automatiquement après des échecs répétés = rien n'est planifié (reprise manuelle requise).
    const smartCfg = smartByKey.get(cfg.key);
    if (smartCfg && !isRunnable(smartCfg)) continue;
    const occurrence = latestOccurrence(def.schedule, cfg.params, now);
    if (!occurrence || occurrence.getTime() < cfg.enabledSince.getTime()) continue;
    // Jours et plage horaire choisis (heure de Paris) : hors plage, aucune exécution n'est créée.
    if (!occurrenceAllowed(cfg, occurrence)) continue;
    const runKey = runKeyFor(cfg.key, occurrence);
    if (def.schedule === 'interval') {
      // Une exécution n'est enregistrée que s'il y a quelque chose à publier : sinon le créneau est simplement noté en mémoire.
      if (env.evaluatedSlots?.get(cfg.key) === occurrence.getTime()) continue;
      env.evaluatedSlots?.set(cfg.key, occurrence.getTime());
      if (await env.prisma.automationRun.findUnique({ where: { runKey }, select: { id: true } })) continue;
      const probe = await BUILDERS[cfg.key]!({ db: env.prisma, now, occurrence, cfg, siteName: await siteName(env.prisma) });
      if (probe.kind === 'skip') continue;
    }
    const late = now.getTime() - occurrence.getTime() > def.graceMinutes * MS.MIN;
    const created = await env.prisma.automationRun.createMany({
      data: [
        {
          automationKey: cfg.key,
          runKey,
          kind: 'SCHEDULED',
          scheduledFor: occurrence,
          status: late ? 'SKIPPED' : 'PENDING',
          lastError: late ? 'missed' : null,
          nextAttemptAt: now,
          nonce: randomBytes(12).toString('hex'), // 24 caractères : Discord n'accepte pas plus de 25
        },
      ],
      skipDuplicates: true,
    });
    planned += created.count;
  }
  return { planned };
}

// ------------------------------------------------------------------------------------------------------------ exécution

type Row = NonNullable<Awaited<ReturnType<PrismaClient['automationRun']['findFirst']>>>;

async function finish(
  env: AutomationEnv,
  row: Row,
  status: 'SENT' | 'FAILED' | 'SKIPPED',
  code: AutomationError | null,
  extra: { messageId?: string; summary?: Record<string, string | number | boolean>; marks?: string[]; incidentIds?: string[] } = {},
) {
  const now = env.now();
  const closed = await env.prisma.$transaction(async (tx) => {
    // Conditionné à l'état « en attente » : une exécution déjà terminée n'est jamais écrasée.
    const updated = await tx.automationRun.updateMany({
      where: { id: row.id, status: 'PENDING' },
      data: {
        status,
        lastError: code,
        lockedUntil: null,
        ...(extra.summary ? { summary: extra.summary } : {}),
        ...(status === 'SENT' ? { sentAt: now, messageId: extra.messageId ?? null } : {}),
      },
    });
    if (updated.count !== 1) return false;
    // Annonce programmée du centre Discord : l'état de l'annonce suit celui de l'exécution (jamais « programmée » pour toujours).
    if (row.automationKey === CENTER_ANNOUNCEMENT_KEY && status !== 'SENT') {
      const id = announcementIdOfRunKey(row.runKey);
      if (id)
        await tx.discordScheduledAnnouncement.updateMany({
          where: { id, status: { in: ['SCHEDULED', 'PUBLISHING'] } },
          data: { status: 'FAILED', errorCode: code ?? 'unknown', updatedAt: now },
        });
    }
    if (status === 'SENT') {
      if (extra.marks?.length)
        await tx.automationItemMark.createMany({
          data: extra.marks.map((itemKey) => ({ automationKey: row.automationKey, itemKey })),
          skipDuplicates: true,
        });
      if (extra.incidentIds?.length)
        await tx.technicalIncident.updateMany({ where: { id: { in: extra.incidentIds }, announcedAt: null }, data: { announcedAt: now } });
    }
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: `automation.run_${status.toLowerCase()}`,
      targetType: 'automation',
      targetId: row.automationKey,
      details: code ? { code } : {},
    });
    return true;
  });
  // SMART : compteur d'échecs consécutifs des exécutions PLANIFIÉES (un envoi réussi le remet à zéro ; au seuil, arrêt automatique).
  if (
    closed &&
    row.kind === 'SCHEDULED' &&
    row.automationKey !== CENTER_ANNOUNCEMENT_KEY &&
    (status === 'SENT' || (status === 'FAILED' && !NOT_A_FAILURE.has(code ?? '')))
  ) {
    const stopped = await recordRunOutcome(env.prisma, row.automationKey, status === 'SENT', code, now).catch(() => false);
    if (stopped)
      env.logger?.warn('Automatisation arrêtée automatiquement après des échecs répétés', { automation: row.automationKey, code });
  }
}

/** Codes d'échec qui ne comptent pas comme une panne de l'automatisation (limitation volontaire ou état attendu). */
const NOT_A_FAILURE: ReadonlySet<string> = new Set(['rate_limited', 'disabled', 'nothing_to_report', 'conditions_not_met']);

async function transient(env: AutomationEnv, row: Row) {
  const next = row.attempts + 1;
  if (next >= MAX_ATTEMPTS) return finish(env, row, 'FAILED', 'discord_unavailable');
  await env.prisma.automationRun.update({
    where: { id: row.id },
    data: {
      attempts: next,
      lockedUntil: null,
      lastError: 'discord_unavailable',
      nextAttemptAt: new Date(env.now().getTime() + backoffMs(next)),
    },
  });
}

/** Traite au plus `limit` exécutions dues. Une panne d'une automatisation n'affecte jamais les autres ni les données du clan. */
export async function processAutomationRuns(env: AutomationEnv, limit = 5): Promise<{ processed: number }> {
  let processed = 0;
  let ctx: ChannelContext | null = null;
  let ctxError: Error | null = null;
  const getCtx = async (): Promise<ChannelContext> => {
    if (ctx) return ctx;
    if (ctxError) throw ctxError;
    try {
      ctx = await loadChannelContext(env.discord, env.guildId);
      return ctx;
    } catch (error) {
      ctxError = error instanceof Error ? error : new DiscordUnavailableError('Contexte Discord indisponible', error);
      throw ctxError;
    }
  };
  for (let i = 0; i < limit; i++) {
    const now = env.now();
    const candidate = await env.prisma.automationRun.findFirst({
      where: {
        kind: 'SCHEDULED',
        status: 'PENDING',
        nextAttemptAt: { lte: now },
        OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
      },
      orderBy: { nextAttemptAt: 'asc' },
    });
    if (!candidate) break;
    const claim = await env.prisma.automationRun.updateMany({
      where: { id: candidate.id, status: 'PENDING', OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
      data: { lockedUntil: new Date(now.getTime() + LOCK_MS) },
    });
    if (claim.count !== 1) continue;
    processed++;
    try {
      await processOne(env, candidate, getCtx);
    } catch (error) {
      env.logger?.error('Automatisation : erreur inattendue', { error });
      await finish(env, candidate, 'FAILED', 'unknown').catch(() => undefined);
    }
  }
  return { processed };
}

async function processOne(env: AutomationEnv, row: Row, getCtx: () => Promise<ChannelContext>, manual = false): Promise<void> {
  // Annonce programmée du DISCORD CONTROL CENTER : même file, mêmes verrous et reprises ; contenu et contrôles propres (center-announcement.ts).
  if (row.automationKey === CENTER_ANNOUNCEMENT_KEY && !manual) {
    const r = await publishCenterAnnouncement(env, row);
    if (r.status === 'RETRY') return transient(env, row);
    if (r.status === 'SENT') return finish(env, row, 'SENT', null, { messageId: r.messageId, summary: r.summary });
    return finish(env, row, r.status, r.code, r.summary ? { summary: r.summary } : {});
  }
  const def = getAutomation(row.automationKey);
  const cfg = await getAutomationConfig(env.prisma, row.automationKey);
  const builder = BUILDERS[row.automationKey];
  if (!def || !cfg || !builder) return finish(env, row, 'FAILED', 'unknown');
  // Désactivée entre-temps, ou salon retiré : rien n'est envoyé. Une exécution MANUELLE se fait même programmation désactivée.
  if (!cfg.enabled && !manual) return finish(env, row, 'SKIPPED', 'disabled');
  if (!cfg.channelId) return finish(env, row, 'FAILED', 'not_configured');
  // SMART : archivage, arrêt automatique, nombre maximal d'envois, conditions avant lecture et heures silencieuses (exécution planifiée seulement).
  const smart = (await getSmart(env.prisma, row.automationKey)) ?? undefined;
  if (smart && !manual) {
    if (smart.archivedAt) return finish(env, row, 'SKIPPED', 'archived');
    if (smart.autoStoppedAt) return finish(env, row, 'SKIPPED', 'auto_stopped');
    if (smart.maxRuns !== null) {
      const sent = await env.prisma.automationRun.count({ where: { automationKey: row.automationKey, kind: 'SCHEDULED', status: 'SENT' } });
      if (sent >= smart.maxRuns) return finish(env, row, 'SKIPPED', 'max_runs');
    }
    const cond = evaluateConditions(smart.conditionMode, smart.conditions, { at: row.scheduledFor });
    if (!cond.met) return finish(env, row, 'SKIPPED', 'conditions_not_met');
    if (inQuietHours(smart, env.now())) {
      // Heures silencieuses : l'envoi est repoussé à leur fin, sans consommer d'essai.
      await env.prisma.automationRun.update({
        where: { id: row.id },
        data: { lockedUntil: null, lastError: null, nextAttemptAt: quietEndsAt(smart, env.now()) },
      });
      return;
    }
  }
  let step: DiagStep = 'context';
  try {
    const c = await getCtx();
    // Confidentialité du salon et des destinataires, relue MAINTENANT (rôles et surcharges Discord, droits du site).
    const verdict = await resolveAutomationTarget(env.prisma, c, def, cfg, hashOfConfig(cfg), env.now());
    if (!verdict.ok) return await finish(env, row, 'FAILED', verdict.code);
    // Anti-spam : au plus N messages par salon et par heure ; au-delà, l'envoi est différé sans consommer d'essai.
    const sentLastHour = await env.prisma.automationRun.count({
      where: {
        status: 'SENT',
        sentAt: { gt: new Date(env.now().getTime() - 3_600_000) },
        summary: { path: ['channelId'], equals: cfg.channelId },
      },
    });
    if (sentLastHour >= MAX_MESSAGES_PER_CHANNEL_PER_HOUR) {
      // Manuel : l'administrateur attend une réponse, pas un envoi différé à son insu.
      if (manual) return await finish(env, row, 'FAILED', 'rate_limited');
      await env.prisma.automationRun.update({
        where: { id: row.id },
        data: { lockedUntil: null, lastError: 'rate_limited', nextAttemptAt: new Date(env.now().getTime() + 10 * MS.MIN) },
      });
      return;
    }
    const built: BuildResult = await builder({
      db: env.prisma,
      now: env.now(),
      // Manuel : la dernière occurrence prévue donne sa période naturelle au message (jamais d'événement inventé).
      occurrence: manual ? (latestOccurrence(def.schedule, cfg.params, env.now()) ?? env.now()) : row.scheduledFor,
      // Jamais l'identifiant du serveur (= @everyone) parmi les rôles : filtré aussi pour les automatisations qui mentionnent leurs rôles.
      cfg: { ...cfg, roleIds: cfg.roleIds.filter((id) => id !== env.guildId) },
      siteName: await siteName(env.prisma),
      manual,
    });
    if (built.kind === 'skip') return await finish(env, row, 'SKIPPED', built.code);
    // SMART : conditions évaluées APRÈS la lecture des données (nombre d'éléments à signaler).
    if (smart && !manual && smart.conditions.some((c) => c.kind === 'min_items')) {
      const n = Number(built.summary.count);
      if (Number.isFinite(n) && !evaluateConditions(smart.conditionMode, smart.conditions, { at: row.scheduledFor, count: n }).met)
        return await finish(env, row, 'SKIPPED', 'conditions_not_met');
    }
    const site = await siteName(env.prisma);
    const custom = applyCustomization(
      built.body,
      def,
      { ...cfg, delivery: verdict.delivery, mentionRoleIds: cfg.mentionRoleIds.filter((id) => id !== env.guildId) },
      { siteName: site, now: env.now(), count: built.summary.count },
      { mentions: true },
    );
    // Atelier Discord (13.7) : champs et clôture ajoutés au texte ; jamais en mode anonymisé (aucune donnée ni décoration en plus).
    const worked =
      smart && verdict.delivery !== 'anonymous'
        ? applyWorkshopText(custom, smart.workshop, def, { siteName: site, now: env.now(), count: built.summary.count })
        : custom;
    const marked = withMarker(worked, row.nonce.slice(0, 12));
    let body =
      verdict.delivery === 'anonymous'
        ? marked
        : withSiteButton(
            marked,
            env.siteUrl,
            presetLinkOf(row.automationKey),
            AUTOMATION_GROUP_ICON[def.group],
            bannerForAutomation(row.automationKey),
          );
    if (smart && verdict.delivery !== 'anonymous') body = applyWorkshopVisuals(body, smart.workshop, env.siteUrl);
    // Reprise sûre : un envoi précédent abouti mais non enregistré (coupure) est reconnu à son repère et adopté, pas republié.
    step = 'adopt';
    const already = await findAlreadyPublished(env, cfg.channelId, c.botId, row.nonce.slice(0, 12));
    step = 'publish';
    const messageId = already ?? (await env.discord.createMessage(cfg.channelId, body, row.nonce)).id;
    await finish(env, row, 'SENT', null, {
      messageId,
      summary: {
        ...built.summary,
        channelId: cfg.channelId,
        delivery: verdict.delivery,
        ...(verdict.waiverId ? { waiverId: verdict.waiverId } : {}),
      },
      marks: built.marks,
      incidentIds: built.incidentIds,
    });
  } catch (error) {
    if (error instanceof DiscordUnavailableError && !manual) return transient(env, row);
    const failure = classifyDiscordFailure(error, step);
    if (failure) {
      // Journal exploitable (Railway) : quel appel, quel statut, quel code Discord — jamais de jeton ni de contenu de message.
      env.logger?.warn('Automatisation : refus de Discord', { automation: row.automationKey, channelId: cfg.channelId, ...failure.log });
      return finish(env, row, 'FAILED', failure.code, { summary: { diagnostic: failure.detail, channelId: cfg.channelId } });
    }
    throw error;
  }
}

async function findAlreadyPublished(env: AutomationEnv, channelId: string, botId: string, marker: string): Promise<string | null> {
  try {
    const recent = await env.discord.listRecentMessages(channelId, 50);
    return recent.find((m) => m.authorId === botId && m.footers.some((f) => f === `${AUTOMATION_MARKER_PREFIX}${marker}`))?.id ?? null;
  } catch (error) {
    if (error instanceof DiscordApiError && (error.status === 403 || error.status === 404)) return null;
    throw error;
  }
}

// ------------------------------------------------------------------------------------------------------------ test et relance

export type AutomationTestResult = { ok: true } | { ok: false; code: AutomationError; detail?: string };

/**
 * Message de TEST : exemple aux valeurs fictives, envoyé dans le salon enregistré, après les MÊMES contrôles qu'un envoi réel
 * (existence, droits du bot, confidentialité). Un test n'écrit ni marque ni donnée du clan ; il est tracé dans l'historique.
 */
export async function sendAutomationTest(
  env: Omit<AutomationEnv, 'now'> & { now?: () => Date },
  actor: { discordId: string; username: string; ip?: string | null },
  automationKey: string,
  candidate?: {
    channelId?: string | null;
    roleIds?: string[];
    title?: string | null;
    body?: string | null;
    color?: number | null;
    delivery?: 'full' | 'anonymous';
  },
): Promise<AutomationTestResult> {
  const def = getAutomation(automationKey);
  const cfg = await getAutomationConfig(env.prisma, automationKey);
  if (!def || !cfg) return { ok: false, code: 'unknown' };
  const now = env.now?.() ?? new Date();
  const target: Pick<AutomationConfigView, 'channelId' | 'roleIds'> = {
    channelId: candidate?.channelId !== undefined ? candidate.channelId : cfg.channelId,
    roleIds: candidate?.roleIds ?? cfg.roleIds,
  };
  const recentTests = await env.prisma.automationRun.count({
    where: { automationKey, kind: 'TEST', createdAt: { gt: new Date(now.getTime() - 10 * MS.MIN) } },
  });
  if (recentTests >= 3) return { ok: false, code: 'rate_limited' };
  const record = (status: 'SENT' | 'FAILED', code: AutomationError | null, messageId: string | null, diagnostic?: string) =>
    env.prisma.$transaction(async (tx) => {
      // Une exécution naît sans message ni date d'envoi (garde-fou de la base) : « envoyé » s'écrit en second.
      const created = await tx.automationRun.create({
        data: {
          automationKey,
          runKey: `test:${automationKey}:${randomBytes(8).toString('hex')}`,
          kind: 'TEST',
          scheduledFor: now,
          status: status === 'SENT' ? 'PENDING' : status,
          lastError: code,
          nonce: randomBytes(12).toString('hex'), // 24 caractères : Discord n'accepte pas plus de 25
          summary: { channelId: target.channelId ?? '', ...(diagnostic ? { diagnostic } : {}) },
        },
      });
      if (status === 'SENT') await tx.automationRun.update({ where: { id: created.id }, data: { status, sentAt: now, messageId } });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: 'automation.test',
        actorDiscordId: actor.discordId,
        actorName: actor.username,
        targetType: 'automation',
        targetId: automationKey,
        details: { ok: status === 'SENT', ...(code ? { code } : {}) },
        ip: actor.ip ?? null,
      });
    });
  let step: DiagStep = 'context';
  try {
    const ctx = await loadChannelContext(env.discord, env.guildId);
    // Mêmes contrôles qu'un envoi réel pour le salon et les droits du bot.
    // Le message de test ne contient que des valeurs fictives et ne notifie personne.
    const custom = {
      title: candidate?.title !== undefined ? candidate.title : cfg.title,
      body: candidate?.body !== undefined ? candidate.body : cfg.body,
      color: candidate?.color !== undefined ? candidate.color : cfg.color,
      mentionRoleIds: cfg.mentionRoleIds,
      delivery: candidate?.delivery ?? cfg.delivery,
    };
    const hash = configHashOf(automationKey, { ...target, ...custom });
    const verdict = await resolveAutomationTarget(env.prisma, ctx, def, { ...target, delivery: custom.delivery }, hash, now);
    // Le message de test ne contient QUE des valeurs fictives : un salon non réservé ne le bloque pas (salon introuvable ou droits du bot, si).
    if (!verdict.ok && verdict.code !== 'audience_not_allowed') {
      await record('FAILED', verdict.code, null);
      return { ok: false, code: verdict.code };
    }
    if (verdict.ok) custom.delivery = verdict.delivery;
    step = 'publish';
    const created = await env.discord.createMessage(
      target.channelId!,
      buildCustomSample(def, await siteName(env.prisma), custom, now),
      randomBytes(12).toString('hex'),
    );
    await record('SENT', null, created.id);
    return { ok: true };
  } catch (error) {
    const failure = classifyDiscordFailure(error, step);
    if (failure) {
      env.logger?.warn('Test d’automatisation : refus de Discord', {
        automation: automationKey,
        channelId: target.channelId,
        ...failure.log,
      });
      if (failure.code === 'discord_unavailable') return { ok: false, code: failure.code, detail: failure.detail };
      await record('FAILED', failure.code, null, failure.detail);
      return { ok: false, code: failure.code, detail: failure.detail };
    }
    throw error;
  }
}

export type RunNowResult =
  | { ok: true; outcome: 'sent'; runId: string; messageId: string }
  /** Aucun événement réel à annoncer : rien n'est envoyé (jamais d'événement inventé). */
  | { ok: true; outcome: 'nothing'; runId: string; reason: AutomationError }
  | { ok: false; code: AutomationError | 'already_running'; runId?: string; detail?: string };

/**
 * « Exécuter maintenant » : produit le VRAI message de l'automatisation (données réelles disponibles), tout de suite, même si sa
 * programmation est désactivée. Mêmes contrôles qu'un envoi planifié (salon, droits du bot, confidentialité / autorisation,
 * anti-spam) ; salon, rôles, mentions et personnalisation viennent de la configuration enregistrée. L'exécution (`MANUAL`) a sa
 * propre clé : le planificateur, les occurrences prévues et la prochaine exécution programmée ne sont pas touchés. Doubles clics :
 * une seule exécution manuelle par automatisation et par fenêtre de 30 secondes (clé unique en base).
 */
class ManualBusyError extends Error {}

export async function runAutomationNow(
  env: AutomationEnv,
  actor: { discordId: string; username: string; ip?: string | null },
  automationKey: string,
): Promise<RunNowResult> {
  const def = getAutomation(automationKey);
  const cfg = await getAutomationConfig(env.prisma, automationKey);
  if (!def || !cfg || !BUILDERS[automationKey]) return { ok: false, code: 'unknown' };
  if (!cfg.channelId) return { ok: false, code: 'not_configured' };
  const now = env.now();
  // Une exécution manuelle restée « en attente » (plantage) est close : elle ne bloque pas la suivante.
  await env.prisma.automationRun.updateMany({
    where: { automationKey, kind: 'MANUAL', status: 'PENDING', createdAt: { lt: new Date(now.getTime() - 10 * MS.MIN) } },
    data: { status: 'FAILED', lastError: 'unknown', lockedUntil: null },
  });
  let row: Row;
  try {
    row = await env.prisma.$transaction(async (tx) => {
      // Verrou par automatisation : le contrôle « récent » et la création sont atomiques (pas de double envoi à la frontière de fenêtre).
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'automation-manual:' + automationKey}, 0))`;
      const recent = await tx.automationRun.count({
        where: { automationKey, kind: 'MANUAL', createdAt: { gt: new Date(now.getTime() - MANUAL_WINDOW_MS) } },
      });
      if (recent > 0) throw new ManualBusyError();
      const created = await tx.automationRun.create({
        data: {
          automationKey,
          runKey: `manual:${automationKey}:${Math.floor(now.getTime() / MANUAL_WINDOW_MS)}`,
          kind: 'MANUAL',
          scheduledFor: now,
          status: 'PENDING',
          nonce: randomBytes(12).toString('hex'), // 24 caractères : Discord n'accepte pas plus de 25
          // Verrou : jamais repris par le planificateur du bot (qui ne traite que les exécutions planifiées).
          lockedUntil: new Date(now.getTime() + LOCK_MS),
          summary: { channelId: cfg.channelId ?? '' },
        },
      });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: 'automation.run_manual',
        actorDiscordId: actor.discordId,
        actorName: actor.username,
        targetType: 'automation',
        targetId: automationKey,
        details: { runId: created.id, enabled: cfg.enabled },
        ip: actor.ip ?? null,
      });
      return created;
    });
  } catch (error) {
    // Clé d'exécution déjà prise : un double clic (ou un autre administrateur) vient de lancer cette automatisation.
    if (error instanceof ManualBusyError) return { ok: false, code: 'already_running' };
    if (typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002')
      return { ok: false, code: 'already_running' };
    throw error;
  }
  let ctx: ChannelContext | null = null;
  try {
    await processOne(env, row, async () => (ctx ??= await loadChannelContext(env.discord, env.guildId)), true);
  } catch (error) {
    env.logger?.error('Exécution manuelle : erreur inattendue', { error });
    await finish(env, row, 'FAILED', 'unknown').catch(() => undefined);
  }
  const done = await env.prisma.automationRun.findUniqueOrThrow({ where: { id: row.id } });
  if (done.status === 'SENT' && done.messageId) return { ok: true, outcome: 'sent', runId: done.id, messageId: done.messageId };
  const code = (done.lastError ?? 'unknown') as AutomationError;
  if (done.status === 'SKIPPED') return { ok: true, outcome: 'nothing', runId: done.id, reason: code };
  const diagnostic = (done.summary as { diagnostic?: unknown } | null)?.diagnostic;
  return { ok: false, code, runId: done.id, ...(typeof diagnostic === 'string' ? { detail: diagnostic } : {}) };
}

/** Relance les exécutions en échec d'une automatisation (une nouvelle tentative ; un message envoyé n'est jamais renvoyé). */
export async function retryFailedRuns(
  prisma: PrismaClient,
  actor: { discordId: string; username: string; ip?: string | null },
  automationKey: string,
  now: Date,
): Promise<{ retried: number }> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.automationRun.updateMany({
      where: { automationKey, kind: 'SCHEDULED', status: 'FAILED', scheduledFor: { gt: new Date(now.getTime() - 24 * 3_600_000) } },
      data: { status: 'PENDING', attempts: 0, lastError: null, lockedUntil: null, nextAttemptAt: now },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'automation.retry',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'automation',
      targetId: automationKey,
      details: { retried: count },
      ip: actor.ip ?? null,
    });
    return { retried: count };
  });
}

export { AUTOMATIONS };
export type { AutomationDef };
