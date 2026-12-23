import type { PrismaClient } from '@robrun/db';
import { DiscordApiError, type DiscordClient } from '../discord/client';
import { escapeMarkdown } from '../events/embed';
import { bannerImage } from '../discord/icon-thumb';
import type { Logger } from '../logger';
import { TROPHY_BY_KEY, describeTier, trophyFinancial, type Rarity } from './catalog';
import { TROPHY_ICON_BY_RARITY, levelBand, levelCrestId, levelOf } from './curve';
import { appearancesFor } from '../identity/service';
import { loadConfig } from './engine';
import { isFinancialClanMetric } from './goals';
import { isXpDerivedMetric, publicXp } from './service';

/**
 * Notifications Discord de progression (phase 13.3) : désactivées par défaut, salon choisi par l'administrateur. Le site met en file
 * (`ProgressionNotice`, dans la transaction de la synchronisation) ; le bot envoie ici un message à la fois, au plus une fois par
 * événement (clé unique + nonce stable), SANS mention (`allowed_mentions` vide), jamais de donnée financière ni de trophée secret, et
 * seulement pour les membres dont la progression est encore « visible du clan » au moment de l'envoi. Aucun rôle Discord n'est modifié.
 */
export const NOTICE_MARKER_PREFIX = 'Progression n° ';
const MAX_ATTEMPTS = 4;
const BATCH = 5;
const RARITY_LABEL: Record<Rarity, string> = {
  COMMON: 'Commun',
  UNCOMMON: 'Peu commun',
  RARE: 'Rare',
  EPIC: 'Épique',
  LEGENDARY: 'Légendaire',
};
const RARITY_COLOR: Record<Rarity, number> = { COMMON: 0x9ca3af, UNCOMMON: 0x2e8b57, RARE: 0x3b82f6, EPIC: 0x9b59b6, LEGENDARY: 0xe0a82e };

/** Vignette premium hébergée par le site (https seulement, sans identifiants ni requête) ; `null` si le site n'est pas public. */
export function noticeThumb(siteUrl: string | null, iconId: string): { url: string } | null {
  if (!siteUrl || !/^[a-z0-9][a-z0-9-]{0,60}$/u.test(iconId)) return null;
  try {
    const u = new URL(siteUrl);
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) return null;
    return { url: `${u.origin}${u.pathname.replace(/\/+$/u, '')}/icons/${iconId}-128.webp` };
  } catch {
    return null;
  }
}

interface Notice {
  id: string;
  kind: string;
  userId: string | null;
  ref: string;
  payload: unknown;
  attempts: number;
}
interface Built {
  embeds: object[];
  components: object[];
}

/** Construit le message, ou `null` quand il ne doit PAS être publié (confidentialité) : la ligne passe alors en SKIPPED. */
export async function buildNotice(prisma: PrismaClient, n: Notice, siteUrl: string | null): Promise<Built | null> {
  const components =
    siteUrl && /^https?:\/\//u.test(siteUrl)
      ? [{ type: 1, components: [{ type: 2, style: 5, label: 'Voir la progression', url: `${siteUrl.replace(/\/+$/u, '')}/progression` }] }]
      : [];
  // Repère unique et stable (jamais réécrit par la marque) : permet de retrouver le message si le bot s'arrête entre l'envoi et l'écriture en base.
  const footer = { text: `${NOTICE_MARKER_PREFIX}${n.id}` };
  if (n.kind === 'GOAL') {
    const goal = await prisma.collectiveGoal.findUnique({ where: { id: n.ref } });
    if (!goal || isFinancialClanMetric(goal.metric)) return null; // jamais d'objectif financier dans un salon
    return {
      embeds: [
        {
          color: 0xc0392b,
          title: '🎯 Objectif collectif atteint',
          description: `Le clan a atteint **${escapeMarkdown(goal.title)}**. Bravo à tous.`,
          footer,
        },
      ],
      components,
    };
  }
  if (!n.userId) return null;
  const prof = await prisma.progressionProfile.findUnique({ where: { userId: n.userId }, select: { visibility: true } });
  if (prof?.visibility !== 'CLAN') return null;
  const user = await prisma.user.findUnique({ where: { id: n.userId }, select: { username: true, globalName: true, inGuild: true } });
  if (!user?.inGuild) return null;
  const name = escapeMarkdown(user.globalName ?? user.username);
  const payload = n.payload as { level?: unknown; key?: unknown; tier?: unknown };
  if (n.kind === 'LEVEL_UP') {
    const level = Number(payload.level);
    if (!Number.isInteger(level)) return null;
    // Le niveau annoncé dans un salon ne doit jamais révéler d'expérience financière : au-delà du niveau « public », rien n'est annoncé.
    if (level > levelOf(await publicXp(prisma, n.userId))) return null;
    // Identité PUBLIQUE du membre, telle que les autres la voient : le lecteur est volontairement un identifiant DIFFÉRENT de la cible
    // (sinon `xpOf` le prendrait pour le membre lui-même et utiliserait son expérience complète : l'accent trahirait un niveau financier).
    const look = (await appearancesFor(prisma, { userId: '', canFinance: false, readOnly: true }, [n.userId]).catch(() => null))?.get(
      n.userId,
    );
    const accent = /^#([0-9a-f]{6})$/iu.exec(look?.accent.tint ?? '')?.[1];
    const thumbnail = noticeThumb(siteUrl, levelCrestId(level));
    return {
      embeds: [
        {
          color: accent ? parseInt(accent, 16) : 0xc0392b,
          title: `⬆️ Niveau ${level}`,
          description: `**${name}** passe au niveau **${level}** (${escapeMarkdown(levelBand(level).name)}).`,
          ...(thumbnail ? { thumbnail } : {}),
          ...(bannerImage(siteUrl, 'niveau') ? { image: bannerImage(siteUrl, 'niveau') } : {}),
          footer,
        },
      ],
      components,
    };
  }
  if (n.kind === 'TROPHY') {
    const def = typeof payload.key === 'string' ? TROPHY_BY_KEY.get(payload.key) : undefined;
    const tier = Number(payload.tier);
    if (!def || trophyFinancial(def) || isXpDerivedMetric(def.metric) || def.secret || !Number.isInteger(tier)) return null; // ni financier, ni dérivé de l'expérience complète, ni secret dans un salon
    const t = def.tiers[tier - 1];
    if (!t) return null;
    return {
      embeds: [
        {
          color: RARITY_COLOR[t.rarity],
          title: `🏆 ${escapeMarkdown(def.name)}`,
          description: `**${name}** débloque ce trophée (${RARITY_LABEL[t.rarity]}).\n_${escapeMarkdown(describeTier(def, tier))}_`,
          ...(noticeThumb(siteUrl, TROPHY_ICON_BY_RARITY[t.rarity])
            ? { thumbnail: noticeThumb(siteUrl, TROPHY_ICON_BY_RARITY[t.rarity]) }
            : {}),
          ...(bannerImage(siteUrl, 'recompense') ? { image: bannerImage(siteUrl, 'recompense') } : {}),
          footer,
        },
      ],
      components,
    };
  }
  return null;
}

async function findAlreadyPublished(
  p: { discord: DiscordClient; logger: Logger },
  channelId: string,
  noticeId: string,
): Promise<string | null> {
  try {
    const bot = await p.discord.getBotUser();
    if (!bot) return null;
    const recent = await p.discord.listRecentMessages(channelId, 50);
    return recent.find((m) => m.authorId === bot.id && m.footers.some((f) => f === `${NOTICE_MARKER_PREFIX}${noticeId}`))?.id ?? null;
  } catch (error) {
    // Historique illisible (droit manquant) : le nonce de Discord protège les doublons récents.
    if (error instanceof DiscordApiError && (error.status === 403 || error.status === 404)) return null;
    throw error;
  }
}

export async function processProgressionNotices(p: {
  prisma: PrismaClient;
  discord: DiscordClient;
  siteUrl: string | null;
  logger: Logger;
}): Promise<{ sent: number; skipped: number }> {
  const cfg = await loadConfig(p.prisma);
  if (!cfg.enabled || !cfg.notifyChannelId) return { sent: 0, skipped: 0 };
  // Ligne restée « en attente » avec toutes ses tentatives (plantage pendant l'envoi) : échec DÉFINITIF explicite, reprise manuelle possible.
  await p.prisma.progressionNotice.updateMany({
    where: { status: 'PENDING', attempts: { gte: MAX_ATTEMPTS } },
    data: { status: 'ERROR', failureReason: 'attempts_exhausted', failedAt: new Date() },
  });
  const rows = await p.prisma.progressionNotice.findMany({
    where: { status: 'PENDING', attempts: { lt: MAX_ATTEMPTS } },
    orderBy: { createdAt: 'asc' },
    take: BATCH,
  });
  let sent = 0;
  let skipped = 0;
  for (const n of rows) {
    // Réservation optimiste : une autre instance qui a déjà pris cette ligne fait échouer le décompte.
    const claim = await p.prisma.progressionNotice.updateMany({
      where: { id: n.id, status: 'PENDING', attempts: n.attempts },
      data: { attempts: n.attempts + 1 },
    });
    if (claim.count !== 1) continue;
    try {
      const msg = await buildNotice(p.prisma, n, p.siteUrl);
      if (!msg) {
        await p.prisma.progressionNotice.update({ where: { id: n.id }, data: { status: 'SKIPPED' } });
        skipped++;
        continue;
      }
      // Reprise après interruption : si le message est déjà dans le salon (envoyé juste avant l'arrêt), on le rattache sans le renvoyer.
      const existing = n.attempts > 0 ? await findAlreadyPublished(p, cfg.notifyChannelId, n.id) : null;
      const messageId =
        existing ??
        (await p.discord.createMessage(cfg.notifyChannelId, { ...msg, allowed_mentions: { parse: [], roles: [] } }, `prog:${n.id}`)).id;
      await p.prisma.progressionNotice.update({ where: { id: n.id }, data: { status: 'SENT', messageId, sentAt: new Date() } });
      sent++;
    } catch (error) {
      // Refus définitif du salon (supprimé, droits retirés) : ERROR, jamais relancé. Panne temporaire : reprise au tour suivant.
      const permanent = error instanceof DiscordApiError && (error.status === 403 || error.status === 404);
      if (permanent || n.attempts + 1 >= MAX_ATTEMPTS)
        await p.prisma.progressionNotice.update({
          where: { id: n.id },
          data: { status: 'ERROR', failureReason: permanent ? 'channel_refused' : 'attempts_exhausted', failedAt: new Date() },
        });
      p.logger.warn('Notification de progression non envoyée', { noticeId: n.id, permanent, error });
    }
  }
  return { sent, skipped };
}
