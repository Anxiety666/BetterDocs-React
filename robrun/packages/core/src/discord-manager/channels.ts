import { z } from 'zod';
import { cleanMessageText } from '../discord-center/compose';
import { failure } from '../discord-center/context';
import { isSnowflake } from '../discord/snowflake';
import type { DiscordChannelWrite, DiscordManagedChannel } from '../discord/types';
import { parseBits } from './bits';
import { discordReason, runWrite, type ManagerContext, type ManagerResult } from './context';
import { checkChannelRights, checkOverwrite, deletionImpact, planReorder } from './structure';

export const MANAGED_CHANNEL_KINDS = { text: 0, voice: 2, category: 4, announcement: 5, forum: 15 } as const;
export type ManagedChannelKind = keyof typeof MANAGED_CHANNEL_KINDS;
const TYPE_LABEL: Record<number, ManagedChannelKind | 'stage'> = {
  0: 'text',
  2: 'voice',
  4: 'category',
  5: 'announcement',
  13: 'stage',
  15: 'forum',
};

export interface ChannelNode {
  id: string;
  name: string;
  kind: ManagedChannelKind | 'stage';
  position: number;
  parentId: string | null;
  topic: string | null;
  nsfw: boolean;
  slowmode: number;
  userLimit: number;
  overwriteCount: number;
  protected: boolean;
  configured: boolean;
}

/** Salons déjà utilisés par une fonction du SERVER MANAGER (accueil, tickets, recrutement, vocal temporaire) : suppression = confirmation renforcée. */
export async function configuredChannelIds(ctx: ManagerContext): Promise<string[]> {
  const { prisma } = ctx.deps;
  const [w, t, r, v] = await Promise.all([
    prisma.welcomeConfig.findUnique({ where: { id: 'welcome' } }),
    prisma.ticketCategory.findMany({ select: { parentChannelId: true } }),
    prisma.recruitmentConfig.findUnique({ where: { id: 'recruitment' } }),
    prisma.tempVoiceConfig.findUnique({ where: { id: 'voice' } }),
  ]);
  const ids = [w?.welcomeChannelId, w?.leaveChannelId, w?.rulesChannelId, r?.notifyChannelId, v?.triggerChannelId, v?.categoryId];
  for (const c of t) ids.push(c.parentChannelId);
  return ids.filter((x): x is string => typeof x === 'string');
}

export async function listChannels(ctx: ManagerContext): Promise<ManagerResult<{ channels: ChannelNode[]; canManage: boolean }>> {
  const configured = new Set(await configuredChannelIds(ctx));
  const rights = checkChannelRights(ctx.actorGuildPerms, ctx.botGuildPerms);
  const channels = ctx.channels
    .map((c): ChannelNode => ({
      id: c.id,
      name: c.name,
      kind: TYPE_LABEL[c.type] ?? 'text',
      position: c.position,
      parentId: c.parentId,
      topic: c.topic,
      nsfw: c.nsfw,
      slowmode: c.slowmode,
      userLimit: c.userLimit,
      overwriteCount: c.overwrites.length,
      protected: ctx.settings.protectedChannelIds.includes(c.id),
      configured: configured.has(c.id),
    }))
    .sort((a, b) => a.position - b.position);
  return { ok: true, channels, canManage: rights.ok };
}

const name = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .transform((s) => cleanMessageText(s).slice(0, 100));

export const channelInputSchema = z
  .object({
    name: name.optional(),
    kind: z.enum(['text', 'voice', 'category', 'announcement', 'forum']).optional(),
    topic: z.string().max(1024).nullable().optional(),
    parentId: z.string().nullable().optional(),
    nsfw: z.boolean().optional(),
    slowmode: z.number().int().min(0).max(21600).optional(),
    userLimit: z.number().int().min(0).max(99).optional(),
  })
  .strict();
export type ChannelInput = z.infer<typeof channelInputSchema>;

function rightsRefusal(ctx: ManagerContext) {
  const r = checkChannelRights(ctx.actorGuildPerms, ctx.botGuildPerms);
  return r.ok ? null : failure(403, r.code ?? 'droit_discord_manquant', r.message ?? 'Droit Discord manquant.');
}

function channelOf(ctx: ManagerContext, id: string): DiscordManagedChannel | null {
  return isSnowflake(id) ? (ctx.channels.find((c) => c.id === id) ?? null) : null;
}

function parentCheck(ctx: ManagerContext, parentId: string | null | undefined, kind: number) {
  if (parentId === undefined || parentId === null) return null;
  if (kind === 4) return failure(422, 'categorie_imbriquee', 'Une catégorie ne se range pas dans une catégorie.');
  const p = channelOf(ctx, parentId);
  if (p?.type !== 4) return failure(422, 'parent_invalide', 'Le parent doit être une catégorie existante.');
  return null;
}

function toWrite(i: ChannelInput, type?: number): DiscordChannelWrite {
  const w: DiscordChannelWrite = {};
  if (i.name !== undefined)
    w.name = type === 0 || type === 5 || type === 15 ? i.name.toLowerCase().replace(/\s+/g, '-').slice(0, 100) : i.name;
  if (i.topic !== undefined) w.topic = i.topic === null ? null : cleanMessageText(i.topic).slice(0, 1024);
  if (i.parentId !== undefined) w.parent_id = i.parentId;
  if (i.nsfw !== undefined) w.nsfw = i.nsfw;
  if (i.slowmode !== undefined) w.rate_limit_per_user = i.slowmode;
  if (i.userLimit !== undefined) w.user_limit = i.userLimit;
  return w;
}

export async function createChannel(ctx: ManagerContext, input: ChannelInput, idempotencyKey: string) {
  const refusal = rightsRefusal(ctx);
  if (refusal) return refusal;
  if (!input.name || !input.kind) return failure(422, 'champs_requis', 'Le nom et le type du salon sont obligatoires.');
  if (ctx.channels.length >= 500) return failure(422, 'limite_discord', 'Discord limite à 500 salons.');
  const type = MANAGED_CHANNEL_KINDS[input.kind];
  const bad = parentCheck(ctx, input.parentId, type);
  if (bad) return bad;
  const body: DiscordChannelWrite = { ...toWrite(input, type), type };
  if (type === 4 || type === 2) delete body.topic;
  return runWrite(ctx, { area: 'CHANNEL', action: 'create', idempotencyKey }, () =>
    ctx.deps.discord.createChannel(ctx.deps.guildId, body, discordReason(ctx.actor, 'création de salon')),
  );
}

export async function updateChannel(ctx: ManagerContext, channelId: string, input: ChannelInput, idempotencyKey: string) {
  const refusal = rightsRefusal(ctx);
  if (refusal) return refusal;
  const ch = channelOf(ctx, channelId);
  if (!ch) return failure(404, 'salon_introuvable', 'Ce salon n’existe pas.');
  if (ctx.settings.protectedChannelIds.includes(ch.id) && !ctx.isOwner)
    return failure(403, 'salon_protege', 'Ce salon est protégé : seul un administrateur principal peut le modifier.');
  if (input.kind !== undefined && MANAGED_CHANNEL_KINDS[input.kind] !== ch.type)
    return failure(422, 'type_immuable', 'Le type d’un salon ne se change pas : créez-en un nouveau.');
  const bad = parentCheck(ctx, input.parentId, ch.type);
  if (bad) return bad;
  const body = toWrite(input, ch.type);
  if (Object.keys(body).length === 0) return failure(422, 'rien_a_modifier', 'Aucune modification demandée.');
  return runWrite(ctx, { area: 'CHANNEL', action: 'update', targetId: ch.id, idempotencyKey }, () =>
    ctx.deps.discord.modifyChannel(ch.id, body, discordReason(ctx.actor, 'modification de salon')),
  );
}

/** Duplique un salon (réglages et surcharges de RÔLES ; jamais de message ni de surcharge de membre). Les droits accordés restent bornés à ceux de l'acteur. */
export async function duplicateChannel(ctx: ManagerContext, channelId: string, idempotencyKey: string) {
  const refusal = rightsRefusal(ctx);
  if (refusal) return refusal;
  const ch = channelOf(ctx, channelId);
  if (!ch) return failure(404, 'salon_introuvable', 'Ce salon n’existe pas.');
  if (ctx.channels.length >= 500) return failure(422, 'limite_discord', 'Discord limite à 500 salons.');
  const overwrites: NonNullable<DiscordChannelWrite['permission_overwrites']> = [];
  for (const o of ch.overwrites) {
    if (o.type !== 'role') continue;
    const allow = parseBits(o.allow);
    const deny = parseBits(o.deny);
    const check = checkOverwrite(ctx.actorGuildPerms, allow, deny);
    if (!check.ok) return failure(403, check.code ?? 'escalade_refusee', `Duplication refusée : ${check.message ?? 'droits excessifs'}`);
    overwrites.push({ id: o.id, type: 0, allow: o.allow, deny: o.deny });
  }
  const body: DiscordChannelWrite = {
    name: `${ch.name}-copie`.slice(0, 100),
    type: ch.type === 13 ? 2 : ch.type,
    parent_id: ch.parentId,
    nsfw: ch.nsfw,
    ...(ch.type === 0 || ch.type === 5 || ch.type === 15 ? { topic: ch.topic, rate_limit_per_user: ch.slowmode } : {}),
    ...(ch.type === 2 || ch.type === 13 ? { user_limit: ch.userLimit } : {}),
    permission_overwrites: overwrites,
  };
  return runWrite(ctx, { area: 'CHANNEL', action: 'duplicate', targetId: ch.id, idempotencyKey }, () =>
    ctx.deps.discord.createChannel(ctx.deps.guildId, body, discordReason(ctx.actor, 'duplication de salon')),
  );
}

/** Aperçu des conséquences d'une suppression (aucune écriture). */
export async function previewChannelDeletion(ctx: ManagerContext, channelId: string) {
  const ch = channelOf(ctx, channelId);
  if (!ch) return failure(404, 'salon_introuvable', 'Ce salon n’existe pas.');
  const configured = await configuredChannelIds(ctx);
  const impact = deletionImpact(ctx.channels, ch.id, configured);
  return { ok: true as const, impact, name: ch.name, protected: ctx.settings.protectedChannelIds.includes(ch.id) };
}

export async function deleteChannel(ctx: ManagerContext, channelId: string, confirmName: string, idempotencyKey: string) {
  const refusal = rightsRefusal(ctx);
  if (refusal) return refusal;
  const ch = channelOf(ctx, channelId);
  if (!ch) return failure(404, 'salon_introuvable', 'Ce salon n’existe pas.');
  if (ctx.settings.protectedChannelIds.includes(ch.id))
    return failure(403, 'salon_protege', 'Ce salon est protégé : retirez d’abord la protection dans les réglages.');
  const configured = await configuredChannelIds(ctx);
  const impact = deletionImpact(ctx.channels, ch.id, configured);
  if (impact.configured)
    return failure(
      409,
      'salon_utilise',
      'Ce salon est utilisé par une fonction du SERVER MANAGER (accueil, tickets, recrutement, vocal) : retirez-le d’abord de sa configuration.',
    );
  if (impact.children > 0)
    return failure(
      409,
      'categorie_non_vide',
      `Cette catégorie contient ${impact.children} salon(s) : déplacez-les ou supprimez-les d’abord.`,
    );
  if (confirmName !== ch.name)
    return failure(422, 'confirmation_requise', 'Saisissez le nom exact du salon pour confirmer la suppression.');
  return runWrite(ctx, { area: 'CHANNEL', action: 'delete', targetId: ch.id, idempotencyKey }, () =>
    ctx.deps.discord.deleteChannel(ch.id, discordReason(ctx.actor, 'suppression de salon')),
  );
}

export async function reorderChannelList(ctx: ManagerContext, desired: { id: string; parentId: string | null }[], idempotencyKey: string) {
  const refusal = rightsRefusal(ctx);
  if (refusal) return refusal;
  if (desired.length === 0 || desired.length > 500) return failure(422, 'ordre_invalide', 'Ordre invalide.');
  const plan = planReorder(ctx.channels, desired);
  if (!plan.ok) return failure(422, plan.code, plan.message);
  if (plan.moves.length === 0) return failure(422, 'rien_a_modifier', 'L’ordre demandé est déjà en place.');
  const locked = plan.moves.find((m) => ctx.settings.protectedChannelIds.includes(m.id));
  if (locked && !ctx.isOwner) return failure(403, 'salon_protege', 'Un salon protégé ne peut pas être déplacé.');
  return runWrite(ctx, { area: 'CHANNEL', action: 'reorder', idempotencyKey }, () =>
    ctx.deps.discord.reorderChannels(ctx.deps.guildId, plan.moves, discordReason(ctx.actor, 'réordonnancement de salons')),
  );
}

export const overwriteSchema = z
  .object({
    targetId: z.string(),
    allow: z.string().regex(/^\d{1,20}$/),
    deny: z.string().regex(/^\d{1,20}$/),
  })
  .strict();

/** Surcharge de droits d'un RÔLE sur un salon : jamais Administrateur/Gérer les rôles, jamais plus que ses propres droits. */
export async function setOverwrite(ctx: ManagerContext, channelId: string, input: z.infer<typeof overwriteSchema>, idempotencyKey: string) {
  const refusal = rightsRefusal(ctx);
  if (refusal) return refusal;
  const ch = channelOf(ctx, channelId);
  if (!ch) return failure(404, 'salon_introuvable', 'Ce salon n’existe pas.');
  if (ctx.settings.protectedChannelIds.includes(ch.id) && !ctx.isOwner)
    return failure(403, 'salon_protege', 'Ce salon est protégé : seul un administrateur principal peut le modifier.');
  const role = ctx.roles.find((r) => r.id === input.targetId);
  if (!role) return failure(404, 'role_introuvable', 'Seules les surcharges de rôles sont gérées (jamais de membre).');
  if (role.id !== ctx.deps.guildId && !ctx.isOwner && role.position >= ctx.roleActor.topPosition)
    return failure(403, 'hierarchie', 'Ce rôle est au-dessus ou au même niveau que votre rôle le plus haut.');
  const check = checkOverwrite(ctx.actorGuildPerms, parseBits(input.allow), parseBits(input.deny));
  if (!check.ok) return failure(403, check.code ?? 'escalade_refusee', check.message ?? 'Surcharge refusée.');
  return runWrite(ctx, { area: 'CHANNEL', action: 'overwrite', targetId: ch.id, idempotencyKey }, () =>
    ctx.deps.discord.setChannelOverwrite(
      ch.id,
      role.id,
      { type: 0, allow: input.allow, deny: input.deny },
      discordReason(ctx.actor, 'surcharge de droits'),
    ),
  );
}

export async function removeOverwrite(ctx: ManagerContext, channelId: string, roleId: string, idempotencyKey: string) {
  const refusal = rightsRefusal(ctx);
  if (refusal) return refusal;
  const ch = channelOf(ctx, channelId);
  if (!ch) return failure(404, 'salon_introuvable', 'Ce salon n’existe pas.');
  if (ctx.settings.protectedChannelIds.includes(ch.id) && !ctx.isOwner)
    return failure(403, 'salon_protege', 'Ce salon est protégé : seul un administrateur principal peut le modifier.');
  const role = ctx.roles.find((r) => r.id === roleId);
  if (!role || !ch.overwrites.some((o) => o.id === roleId && o.type === 'role'))
    return failure(404, 'surcharge_introuvable', 'Aucune surcharge pour ce rôle sur ce salon.');
  if (role.id !== ctx.deps.guildId && !ctx.isOwner && role.position >= ctx.roleActor.topPosition)
    return failure(403, 'hierarchie', 'Ce rôle est au-dessus ou au même niveau que votre rôle le plus haut.');
  return runWrite(ctx, { area: 'CHANNEL', action: 'overwrite_remove', targetId: ch.id, idempotencyKey }, () =>
    ctx.deps.discord.deleteChannelOverwrite(ch.id, roleId, discordReason(ctx.actor, 'retrait de surcharge')),
  );
}
