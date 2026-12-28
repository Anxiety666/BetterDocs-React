import 'server-only';
import {
  CHANNEL_KINDS,
  channelAudienceForKind,
  ERROR_LABELS,
  NOTIFICATION_STATUSES,
  checkPublishTarget,
  describeChannels,
  getFinancialNotificationSettings,
  listFinancialNotifications,
  retryFinancialNotifications,
  sendFinancialTestMessage,
  setFinancialNotificationSettings,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { discordLinkState, loadContextOr503, refusalMessage } from './announcement-discord';
import { readJson } from './http';

const AREA = ['admin.access', 'settings.view'] as const;
const MANAGE = ['admin.access', 'settings.manage'] as const;
const SNOWFLAKE = /^\d{17,20}$/;
const actorOf = (g: { ctx: { user: { discordId: string; username: string } }; ip: string }) => ({
  discordId: g.ctx.user.discordId,
  username: g.ctx.user.username,
  ip: g.ip,
});

/** GET — réglages et salons disponibles (avec les droits du bot dans chacun), choisis par NOM comme pour les annonces. */
export async function handleGetFinancialNotifications(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: AREA,
    consider: ['settings.manage'],
    userLimit: { name: 'fin-notif', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const loaded = await loadContextOr503(deps);
  return jsonResponse({
    canManage: g.ctx.permissions.has('settings.manage'),
    settings: await getFinancialNotificationSettings(deps.prisma),
    available: loaded.ok,
    discord: discordLinkState(loaded, loaded.ok ? loaded.ctx.channels.length : 0),
    channels: loaded.ok ? await describeWithAudience(deps, loaded.ctx) : [],
    botRequirements: ['Voir le salon', 'Envoyer des messages', 'Intégrer des liens'],
    errorLabels: ERROR_LABELS,
  });
}

/** Salons du serveur, avec pour chaque nature (ajouts / retraits) la réponse à : ce salon est-il réservé aux membres qui ont le droit de consulter ? */
async function describeWithAudience(deps: Deps, ctx: Parameters<typeof describeChannels>[0]) {
  const out = [];
  for (const c of describeChannels(ctx)) {
    const restricted = { ADDITIONS: false, WITHDRAWALS: false };
    for (const kind of CHANNEL_KINDS) restricted[kind] = (await channelAudienceForKind(deps.prisma, ctx, c.id, kind)).ok;
    out.push({ ...c, restricted });
  }
  return out;
}

const channelSchema = z.object({ enabled: z.boolean(), channelId: z.string().regex(SNOWFLAKE).nullable() }).strict();
const putSchema = z.object({ additions: channelSchema, withdrawals: channelSchema, includeReason: z.boolean() }).strict();

/** PUT — enregistre les réglages. Un salon choisi doit exister et le bot doit y avoir ses trois droits ; activer sans salon est refusé. */
export async function handlePutFinancialNotifications(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'fin-notif-write', limit: 10, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, putSchema, 2048);
  if (!body.ok) return body.response;
  const current = await getFinancialNotificationSettings(deps.prisma);
  const toCheck = [
    ['ADDITIONS', body.data.additions.channelId, current.additions.channelId],
    ['WITHDRAWALS', body.data.withdrawals.channelId, current.withdrawals.channelId],
  ] as const;
  // Un salon NOUVEAU est revérifié sur Discord (droits du bot, public autorisé). Un salon ACTIVÉ l'est aussi : activer une publication
  // dans un salon devenu visible de tous doit être refusé, pas seulement le choix d'un nouveau salon.
  const enabledNow = [body.data.additions, body.data.withdrawals];
  const changed = toCheck
    .map(([kind, next, prev], i) => ({ kind, id: next, fresh: next !== prev, enabled: enabledNow[i]!.enabled }))
    .filter(
      (x): x is { kind: (typeof CHANNEL_KINDS)[number]; id: string; fresh: boolean; enabled: boolean } =>
        x.id !== null && (x.fresh || x.enabled),
    );
  if (changed.length > 0) {
    const loaded = await loadContextOr503(deps);
    if (!loaded.ok) return loaded.response;
    for (const { id, kind } of changed) {
      // Un salon d'annonces (type 5) peut être suivi par d'autres serveurs : jamais pour des montants.
      if (loaded.ctx.channels.find((c) => c.id === id)?.type === 5)
        return apiError(
          409,
          'salon_refuse',
          'Ce salon d’annonces peut être suivi par d’autres serveurs : choisissez un salon textuel ordinaire.',
        );
      const check = checkPublishTarget(loaded.ctx, id, { targetRoleIds: [], mentionRoleId: null });
      if (!check.ok) return apiError(409, 'salon_refuse', refusalMessage(check));
      const audience = await channelAudienceForKind(deps.prisma, loaded.ctx, id, kind);
      if (!audience.ok)
        return apiError(
          409,
          'salon_refuse',
          `Ce salon est visible par des membres qui n’ont pas le droit de consulter ces montants${audience.leaks.length ? ` (${audience.leaks.slice(0, 5).join(', ')})` : ''}. Choisissez un salon réservé aux rôles autorisés.`,
        );
    }
  }
  const r = await setFinancialNotificationSettings(deps.prisma, actorOf(g), body.data, deps.now());
  if (!r.ok)
    return r.code === 'channel_required'
      ? apiError(422, 'salon_requis', 'Choisissez un salon avant d’activer cette publication.')
      : apiError(422, 'salon_invalide', 'Identifiant de salon invalide.');
  return jsonResponse({ settings: r.settings });
}

/** GET — file d'envoi : états, erreurs (codes stables) et références, jamais de montant ni de nom. ?status= &page= */
export async function handleFinancialNotificationQueue(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: AREA, userLimit: { name: 'fin-notif-queue', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const q = new URL(req.url).searchParams;
  const status = q.get('status');
  const page = Number(q.get('page') ?? '1');
  if ((status && !(NOTIFICATION_STATUSES as readonly string[]).includes(status)) || !Number.isInteger(page) || page < 1)
    return apiError(400, 'requete_invalide', 'Paramètres invalides.');
  return jsonResponse(
    await listFinancialNotifications(deps.prisma, {
      status: status ? (status as (typeof NOTIFICATION_STATUSES)[number]) : undefined,
      page,
    }),
  );
}

const retrySchema = z
  .object({
    id: z
      .string()
      .regex(/^[a-z0-9]{20,32}$/)
      .optional(),
  })
  .strict();

/** POST — relance les envois en échec (un seul ou tous). */
export async function handleRetryFinancialNotifications(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'fin-notif-retry', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, retrySchema, 1024);
  if (!body.ok) return body.response;
  return jsonResponse(await retryFinancialNotifications(deps.prisma, actorOf(g), body.data, deps.now()));
}

const testSchema = z.object({ channelKind: z.enum(CHANNEL_KINDS) }).strict();

/** POST — message de test dans le salon configuré (aucune donnée financière), après contrôle des droits du bot. */
export async function handleTestFinancialNotification(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'fin-notif-test', limit: 6, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, testSchema, 1024);
  if (!body.ok) return body.response;
  const r = await sendFinancialTestMessage(
    { prisma: deps.prisma, discord: deps.discord, guildId: deps.config.guildId, now: deps.now },
    actorOf(g),
    body.data.channelKind,
  );
  if (r.ok) return jsonResponse({ ok: true });
  if (r.code === 'not_configured') return apiError(409, 'salon_non_configure', 'Choisissez et enregistrez d’abord un salon.');
  if (r.code === 'discord_unavailable') return apiError(503, 'discord_indisponible', 'Discord est injoignable pour le moment.');
  return apiError(409, 'test_refuse', ERROR_LABELS[r.code]);
}
