import 'server-only';
import {
  buildDiscordAnnouncement,
  checkPublishTarget,
  describeChannels,
  getAnnouncementChannelId,
  getSiteSettings,
  IMPORTANCES,
  loadChannelContext,
  retryDiscordPublication,
  setAnnouncementChannelId,
  DiscordApiError,
  DiscordUnavailableError,
  describeDiscordFailure,
  type ChannelReadFailure,
  type ChannelContext,
  type DiscordPublishRequest,
  type PublishCheck,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { readJson } from './http';

/** Corps `discord` des créations/modifications : seul « publier ou non » et le rôle à mentionner viennent du client, JAMAIS le salon. */
export const discordRequestSchema = z
  .object({
    publish: z.boolean(),
    mentionRoleId: z
      .string()
      .regex(/^\d{17,20}$/)
      .nullable()
      .optional(),
  })
  .strict();
export type DiscordRequestBody = z.infer<typeof discordRequestSchema>;

const PERM_LABEL: Record<string, string> = {
  view_channel: 'Voir le salon',
  send_messages: 'Envoyer des messages',
  embed_links: 'Intégrer des liens',
};

export function refusalMessage(check: Extract<PublishCheck, { ok: false }>): string {
  switch (check.code) {
    case 'channel_not_found':
      return 'Le salon Discord configuré est introuvable (supprimé ou inaccessible au bot).';
    case 'missing_permissions':
      return `Le bot ne peut pas publier dans ce salon. Droits manquants : ${(check.missing ?? []).map((m) => PERM_LABEL[m] ?? m).join(', ')}.`;
    case 'channel_not_private':
      return `Annonce réservée à certains rôles : ce salon est accessible à d'autres membres (${(check.leaks ?? []).join(', ')}). Choisissez un salon réservé aux rôles ciblés ou publiez sur le site uniquement.`;
    case 'mention_not_allowed':
      return 'Ce rôle ne peut pas être mentionné (inexistant, non mentionnable, @everyone, ou hors des rôles ciblés).';
  }
}

export type DiscordTarget =
  { ok: true; request: DiscordPublishRequest; channelName: string; warnings: string[] } | { ok: false; response: Response };

export type ContextLoad =
  | { ok: true; ctx: ChannelContext; syncedAt: string; skipped: number }
  | { ok: false; response: Response; failure: ChannelReadFailure; syncedAt: null };

/**
 * Lit le contexte Discord (frais). Panne : 503 AVEC la raison exacte (famille, statut HTTP, code Discord, appel, que faire) : jamais
 * un « injoignable » générique (13.7.6). Jamais de décision sans données. Même lecture pour tous les sélecteurs de salons du site.
 */
export async function loadContextOr503(deps: Deps): Promise<ContextLoad> {
  try {
    const ctx = await loadChannelContext(deps.discord, deps.config.guildId);
    return { ok: true, ctx, syncedAt: deps.now().toISOString(), skipped: deps.discord.lastChannelListSkipped };
  } catch (error) {
    if (error instanceof DiscordUnavailableError || error instanceof DiscordApiError) {
      const failure = describeDiscordFailure(error);
      return {
        ok: false,
        failure,
        syncedAt: null,
        response: jsonResponse(
          {
            erreur: 'discord_indisponible',
            message: `${failure.label} : ${failure.what} ${failure.how}`,
            echec: failure,
          },
          503,
        ),
      };
    }
    throw error;
  }
}

/** État de lecture des salons pour l'interface (raison exacte, dernière synchronisation) : même forme pour tous les sélecteurs. */
export function discordLinkState(loaded: ContextLoad, channelCount: number) {
  return loaded.ok
    ? { ok: true as const, syncedAt: loaded.syncedAt, skipped: loaded.skipped, channelCount }
    : { ok: false as const, syncedAt: null, failure: loaded.failure, skipped: 0, channelCount: 0 };
}

/**
 * Valide une demande de publication Discord : salon = réglage serveur, droits du bot, CONFIDENTIALITÉ (annonce ciblée = salon réservé),
 * mention explicite. Même règle que le worker du bot (qui la revérifie à l'envoi).
 */
export async function resolveDiscordTarget(
  deps: Deps,
  p: { targetRoleIds: readonly string[]; mentionRoleId: string | null },
): Promise<DiscordTarget> {
  const channelId = await getAnnouncementChannelId(deps.prisma);
  if (!channelId)
    return {
      ok: false,
      response: apiError(
        409,
        'salon_non_configure',
        "Aucun salon Discord de destination n'est configuré (Administration → Configuration).",
      ),
    };
  const loaded = await loadContextOr503(deps);
  if (!loaded.ok) return loaded;
  const check = checkPublishTarget(loaded.ctx, channelId, p);
  if (!check.ok) return { ok: false, response: apiError(409, 'publication_discord_refusee', refusalMessage(check)) };
  const channel = loaded.ctx.channels.find((c) => c.id === channelId)!;
  return {
    ok: true,
    request: { publish: true, channelId, mentionRoleId: p.mentionRoleId },
    channelName: channel.name,
    warnings: check.warnings,
  };
}

const previewSchema = z
  .object({
    title: z.string().max(400),
    content: z.string().max(20_000),
    importance: z.enum(IMPORTANCES),
    publishAt: z.iso.datetime({ offset: true }).nullable().optional(),
    roleIds: z
      .array(z.string().regex(/^\d{17,20}$/))
      .max(25)
      .optional(),
    mentionRoleId: z
      .string()
      .regex(/^\d{17,20}$/)
      .nullable()
      .optional(),
  })
  .strict();

const MANAGE_ANY = ['announcements.create', 'announcements.update'] as const;

/**
 * POST /api/announcements/manage/preview — aperçu EXACT du message Discord (même constructeur que la publication) et verdict du
 * salon. Aucun envoi, aucune écriture. Réservé à ceux qui peuvent créer ou modifier une annonce.
 */
export async function handlePreviewAnnouncement(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: [],
    anyOf: MANAGE_ANY,
    mutate: true,
    userLimit: { name: 'ann-preview', limit: 40, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, previewSchema, 32 * 1024);
  if (!body.ok) return body.response;
  const b = body.data;
  const title = b.title.trim();
  const content = b.content.trim();
  if (!title || !content) return apiError(422, 'donnees_invalides', 'Le titre et le contenu sont nécessaires pour l’aperçu.');
  const settings = await getSiteSettings(deps.prisma);
  const message = buildDiscordAnnouncement({
    title: title.slice(0, 120),
    content: content.slice(0, 5000),
    importance: b.importance,
    author: g.ctx.user.username,
    publishAt: b.publishAt ? new Date(b.publishAt) : deps.now(),
    siteName: settings.displayName,
    primaryColor: settings.primaryColor,
    siteUrl: deps.config.appOrigin,
    mentionRoleId: b.mentionRoleId ?? null,
  });
  const channelId = await getAnnouncementChannelId(deps.prisma);
  let verdict:
    | { state: 'not_configured' }
    | { state: 'unavailable' }
    | { state: 'ok'; warnings: string[] }
    | { state: 'refused'; code: string; message: string } = {
    state: 'not_configured',
  };
  let channelName: string | null = null;
  if (channelId) {
    const loaded = await loadContextOr503(deps);
    if (!loaded.ok) verdict = { state: 'unavailable' };
    else {
      channelName = loaded.ctx.channels.find((c) => c.id === channelId)?.name ?? null;
      const check = checkPublishTarget(loaded.ctx, channelId, { targetRoleIds: b.roleIds ?? [], mentionRoleId: b.mentionRoleId ?? null });
      verdict = check.ok
        ? { state: 'ok', warnings: check.warnings }
        : { state: 'refused', code: check.code, message: refusalMessage(check) };
    }
  }
  return jsonResponse({ message, channel: channelId ? { id: channelId, name: channelName } : null, verdict });
}

/** POST /api/announcements/manage/{id}/discord-retry — relance une publication en erreur (revérifiée par le worker). */
export async function handleRetryDiscord(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['announcements.update'],
    mutate: true,
    userLimit: { name: 'ann-write', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!/^[a-z0-9]{20,32}$/.test(id)) return apiError(400, 'requete_invalide', "Identifiant d'annonce invalide.");
  const r = await retryDiscordPublication(deps.prisma, { discordId: g.ctx.user.discordId, username: g.ctx.user.username, ip: g.ip }, id);
  if (r.ok) return jsonResponse({ ok: true });
  if (r.code === 'not_found') return apiError(404, 'publication_introuvable', "Cette annonce n'a pas de publication Discord.");
  return apiError(409, 'publication_pas_en_erreur', "La publication Discord n'est pas en erreur.");
}

const AREA = ['admin.access', 'settings.view'] as const;
const MANAGE = ['admin.access', 'settings.manage'] as const;

/** GET /api/admin/announcement-discord — salon de destination et salons disponibles (avec les droits du bot dans chacun). */
export async function handleGetAnnouncementDiscord(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: AREA,
    consider: ['settings.manage'],
    userLimit: { name: 'ann-discord', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const channelId = await getAnnouncementChannelId(deps.prisma);
  const canManage = g.ctx.permissions.has('settings.manage');
  const loaded = await loadContextOr503(deps);
  return jsonResponse({
    canManage,
    channelId,
    available: loaded.ok,
    discord: discordLinkState(loaded, loaded.ok ? loaded.ctx.channels.length : 0),
    channels: loaded.ok ? describeChannels(loaded.ctx) : [],
    botRequirements: ['Voir le salon', 'Envoyer des messages', 'Intégrer des liens'],
  });
}

const putSchema = z
  .object({
    channelId: z
      .string()
      .regex(/^\d{17,20}$/)
      .nullable(),
  })
  .strict();

/** PUT /api/admin/announcement-discord — choisit (ou efface) le salon. Refusé si le bot n'y a pas les droits strictement nécessaires. */
export async function handlePutAnnouncementDiscord(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'ann-discord-write', limit: 10, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, putSchema, 1024);
  if (!body.ok) return body.response;
  const { channelId } = body.data;
  if (channelId) {
    const loaded = await loadContextOr503(deps);
    if (!loaded.ok) return loaded.response;
    const check = checkPublishTarget(loaded.ctx, channelId, { targetRoleIds: [], mentionRoleId: null });
    if (!check.ok) return apiError(409, 'salon_refuse', refusalMessage(check));
  }
  await setAnnouncementChannelId(
    deps.prisma,
    { discordId: g.ctx.user.discordId, username: g.ctx.user.username, ip: g.ip },
    channelId,
    deps.now(),
  );
  return jsonResponse({ channelId });
}
