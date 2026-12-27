import { z } from 'zod';
import { cleanMessageText } from '../discord-center/compose';
import { failure } from '../discord-center/context';
import { isSnowflake } from '../discord/snowflake';
import type { DiscordRoleData, DiscordRoleWrite } from '../discord/types';
import { dangerOf, decodeBits, parseBits, type DecodedBit } from './bits';
import { discordReason, runWrite, type ManagerContext, type ManagerResult } from './context';
import { checkRoleAssign, checkRoleEdit, compareRoles, previewRoleChange, type RolePreview } from './role-policy';

export interface RoleView {
  id: string;
  name: string;
  color: number;
  position: number;
  hoist: boolean;
  mentionable: boolean;
  managed: boolean;
  botRole: boolean;
  unicodeEmoji: string | null;
  permissions: string;
  permissionList: DecodedBit[];
  danger: 'normal' | 'sensible' | 'critique';
  isEveryone: boolean;
  protected: boolean;
  memberCount: number;
  /** Ce rôle peut-il être modifié / attribué par VOUS (hiérarchie, droits, protection) ? */
  youCanEdit: boolean;
  youCanAssign: boolean;
}

/** Nombre de membres par rôle d'après le cache de la base (jamais d'appel membre par membre). */
async function memberCounts(ctx: ManagerContext): Promise<Map<string, number>> {
  const rows = await ctx.deps.prisma.user.findMany({ where: { inGuild: true }, select: { roleIds: true }, take: 10_000 });
  const counts = new Map<string, number>();
  for (const r of rows) for (const id of r.roleIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

export async function listRoles(ctx: ManagerContext): Promise<ManagerResult<{ roles: RoleView[]; youTop: number; botTop: number }>> {
  const counts = await memberCounts(ctx);
  const { deps } = ctx;
  const roles = ctx.roles
    .map((r): RoleView => {
      const perms = parseBits(r.permissions);
      const edit = checkRoleEdit({
        guildId: deps.guildId,
        actor: ctx.roleActor,
        bot: ctx.roleBot,
        target: r,
        protectedRoleIds: ctx.settings.protectedRoleIds,
        action: 'update',
      });
      const assign = checkRoleAssign({
        guildId: deps.guildId,
        actor: ctx.roleActor,
        bot: ctx.roleBot,
        role: r,
        memberTopPosition: -1,
        memberIsGuildOwner: false,
        protectedRoleIds: ctx.settings.protectedRoleIds,
        selfTarget: false,
      });
      return {
        id: r.id,
        name: r.name,
        color: r.color,
        position: r.position,
        hoist: r.hoist === true,
        mentionable: r.mentionable === true,
        managed: r.managed,
        botRole: r.botRole === true,
        unicodeEmoji: r.unicodeEmoji ?? null,
        permissions: r.permissions ?? '0',
        permissionList: decodeBits(perms),
        danger: dangerOf(perms),
        isEveryone: r.id === deps.guildId,
        protected: ctx.settings.protectedRoleIds.includes(r.id),
        memberCount: r.id === deps.guildId ? Array.from(counts.values()).reduce((m, v) => Math.max(m, v), 0) : (counts.get(r.id) ?? 0),
        youCanEdit: edit.ok,
        youCanAssign: assign.ok,
      };
    })
    .sort((a, b) => b.position - a.position);
  return { ok: true, roles, youTop: ctx.roleActor.topPosition, botTop: ctx.roleBot.topPosition };
}

/** Droits effectifs d'un MEMBRE : union des rôles + @everyone ; le propriétaire et Administrateur = tout. */
export function effectiveMemberPermissions(ctx: ManagerContext, roleIds: readonly string[]): DecodedBit[] {
  const byId = new Map(ctx.roles.map((r) => [r.id, r]));
  let p = parseBits(byId.get(ctx.deps.guildId)?.permissions);
  for (const id of roleIds) p |= parseBits(byId.get(id)?.permissions);
  return decodeBits(p);
}

export function compareTwoRoles(ctx: ManagerContext, a: string, b: string): ManagerResult<{ comparison: ReturnType<typeof compareRoles> }> {
  const ra = ctx.roles.find((r) => r.id === a);
  const rb = ctx.roles.find((r) => r.id === b);
  if (!ra || !rb) return failure(404, 'role_introuvable', 'Un des deux rôles n’existe pas.');
  return { ok: true, comparison: compareRoles(ra, rb) };
}

// ---------------------------------------------------------------------------------------------------------------- écriture

const emoji = z
  .string()
  .max(16)
  .refine(
    (s) => s === '' || (/\p{Extended_Pictographic}/u.test(s) && !/[\p{L}\p{N}\s<>@#&]/u.test(s)),
    'Un seul émoji Unicode est accepté.',
  );

export const roleInputSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    color: z.number().int().min(0).max(0xffffff).optional(),
    hoist: z.boolean().optional(),
    mentionable: z.boolean().optional(),
    permissions: z
      .string()
      .regex(/^\d{1,20}$/)
      .optional(),
    unicodeEmoji: emoji.nullable().optional(),
  })
  .strict();
export type RoleInput = z.infer<typeof roleInputSchema>;

function toWrite(i: RoleInput): DiscordRoleWrite {
  const w: DiscordRoleWrite = {};
  if (i.name !== undefined) w.name = cleanMessageText(i.name).slice(0, 100);
  if (i.color !== undefined) w.color = i.color;
  if (i.hoist !== undefined) w.hoist = i.hoist;
  if (i.mentionable !== undefined) w.mentionable = i.mentionable;
  if (i.permissions !== undefined) w.permissions = i.permissions;
  if (i.unicodeEmoji !== undefined) w.unicode_emoji = i.unicodeEmoji === '' ? null : i.unicodeEmoji;
  return w;
}

function roleOf(ctx: ManagerContext, id: string): DiscordRoleData | null {
  return isSnowflake(id) ? (ctx.roles.find((r) => r.id === id) ?? null) : null;
}

/** Aperçu SANS écriture des conséquences d'une modification de droits. */
export async function previewRole(
  ctx: ManagerContext,
  roleId: string,
  newPermissions: string,
): Promise<ManagerResult<{ preview: RolePreview }>> {
  const role = roleOf(ctx, roleId);
  if (!role) return failure(404, 'role_introuvable', 'Ce rôle n’existe pas.');
  const verdict = checkRoleEdit({
    guildId: ctx.deps.guildId,
    actor: ctx.roleActor,
    bot: ctx.roleBot,
    target: role,
    newPermissions,
    protectedRoleIds: ctx.settings.protectedRoleIds,
    action: 'update',
  });
  if (!verdict.ok) return failure(verdict.status, verdict.code, verdict.message);
  const rows = await ctx.deps.prisma.user.findMany({ where: { inGuild: true }, select: { roleIds: true }, take: 10_000 });
  return {
    ok: true,
    preview: previewRoleChange({ before: role.permissions, after: newPermissions, memberRoleIds: rows.map((r) => r.roleIds), roleId }),
  };
}

export async function createRole(ctx: ManagerContext, input: RoleInput, idempotencyKey: string) {
  const v = checkRoleEdit({
    guildId: ctx.deps.guildId,
    actor: ctx.roleActor,
    bot: ctx.roleBot,
    target: null,
    newPermissions: input.permissions ?? '0',
    protectedRoleIds: ctx.settings.protectedRoleIds,
    action: 'create',
  });
  if (!v.ok) return failure(v.status, v.code, v.message);
  if (!input.name) return failure(422, 'nom_requis', 'Le nom du rôle est obligatoire.');
  if (ctx.roles.length >= 250) return failure(422, 'limite_discord', 'Discord limite à 250 rôles.');
  const body = toWrite({ permissions: '0', ...input });
  return runWrite(ctx, { area: 'ROLE', action: 'create', idempotencyKey }, () =>
    ctx.deps.discord.createRole(ctx.deps.guildId, body, discordReason(ctx.actor, 'création de rôle')),
  );
}

export async function updateRole(ctx: ManagerContext, roleId: string, input: RoleInput, idempotencyKey: string) {
  const role = roleOf(ctx, roleId);
  if (!role) return failure(404, 'role_introuvable', 'Ce rôle n’existe pas.');
  const v = checkRoleEdit({
    guildId: ctx.deps.guildId,
    actor: ctx.roleActor,
    bot: ctx.roleBot,
    target: role,
    newPermissions: input.permissions,
    protectedRoleIds: ctx.settings.protectedRoleIds,
    action: 'update',
  });
  if (!v.ok) return failure(v.status, v.code, v.message);
  if (role.id === ctx.deps.guildId && (input.name !== undefined || input.hoist || input.mentionable || input.unicodeEmoji))
    return failure(422, 'everyone_nom', '@everyone : seuls les droits peuvent être modifiés.');
  const body = toWrite(input);
  if (Object.keys(body).length === 0) return failure(422, 'rien_a_modifier', 'Aucune modification demandée.');
  return runWrite(ctx, { area: 'ROLE', action: 'update', targetId: roleId, idempotencyKey }, () =>
    ctx.deps.discord.modifyRole(ctx.deps.guildId, roleId, body, discordReason(ctx.actor, 'modification de rôle')),
  );
}

/** Duplique un rôle (nom « … (copie) », mêmes droits SAUF le droit Administrateur et les droits que vous ne possédez pas : jamais d'élévation). */
export async function duplicateRole(ctx: ManagerContext, roleId: string, idempotencyKey: string) {
  const role = roleOf(ctx, roleId);
  if (!role) return failure(404, 'role_introuvable', 'Ce rôle n’existe pas.');
  if (role.managed || role.id === ctx.deps.guildId) return failure(422, 'role_non_duplicable', 'Ce rôle ne peut pas être dupliqué.');
  const own = ctx.roleActor.discordPerms;
  const perms = (parseBits(role.permissions) & own & ~(1n << 3n)).toString();
  const input: RoleInput = {
    name: `${role.name} (copie)`.slice(0, 100),
    color: role.color,
    hoist: role.hoist === true,
    mentionable: role.mentionable === true,
    permissions: perms,
    ...(role.unicodeEmoji ? { unicodeEmoji: role.unicodeEmoji } : {}),
  };
  return createRole(ctx, input, idempotencyKey);
}

/** Suppression : nom saisi identique obligatoire ; rôle encore porté par des membres = mention dans l'aperçu (`memberCount`). */
export async function deleteRole(ctx: ManagerContext, roleId: string, confirmName: string, idempotencyKey: string) {
  const role = roleOf(ctx, roleId);
  if (!role) return failure(404, 'role_introuvable', 'Ce rôle n’existe pas.');
  const v = checkRoleEdit({
    guildId: ctx.deps.guildId,
    actor: ctx.roleActor,
    bot: ctx.roleBot,
    target: role,
    protectedRoleIds: ctx.settings.protectedRoleIds,
    action: 'delete',
  });
  if (!v.ok) return failure(v.status, v.code, v.message);
  if (confirmName !== role.name)
    return failure(422, 'confirmation_requise', 'Saisissez le nom exact du rôle pour confirmer la suppression.');
  return runWrite(ctx, { area: 'ROLE', action: 'delete', targetId: roleId, idempotencyKey }, () =>
    ctx.deps.discord.deleteRole(ctx.deps.guildId, roleId, discordReason(ctx.actor, 'suppression de rôle')),
  );
}

/**
 * Réordonne des rôles : l'ordre demandé est appliqué aux positions que ces rôles occupent déjà (aucun rôle ne peut monter au-dessus de
 * la plus haute position déjà détenue par l'un d'eux) ; chacun doit être modifiable par vous ET par le bot.
 */
export async function reorderRoles(ctx: ManagerContext, orderedIds: string[], idempotencyKey: string) {
  if (new Set(orderedIds).size !== orderedIds.length || orderedIds.length < 2 || orderedIds.length > 100)
    return failure(422, 'ordre_invalide', 'Ordre invalide (2 à 100 rôles distincts).');
  const roles: DiscordRoleData[] = [];
  for (const id of orderedIds) {
    const r = roleOf(ctx, id);
    if (!r) return failure(404, 'role_introuvable', 'Un des rôles n’existe pas.');
    const v = checkRoleEdit({
      guildId: ctx.deps.guildId,
      actor: ctx.roleActor,
      bot: ctx.roleBot,
      target: r,
      protectedRoleIds: ctx.settings.protectedRoleIds,
      action: 'reorder',
    });
    if (!v.ok) return failure(v.status, v.code, `${r.name} : ${v.message}`);
    roles.push(r);
  }
  const slots = roles.map((r) => r.position).sort((a, b) => b - a);
  const positions = orderedIds.map((id, i) => ({ id, position: slots[i]! }));
  if (positions.every((p) => roleOf(ctx, p.id)?.position === p.position))
    return failure(422, 'rien_a_modifier', 'L’ordre demandé est déjà en place.');
  return runWrite(ctx, { area: 'ROLE', action: 'reorder', idempotencyKey }, () =>
    ctx.deps.discord.reorderRoles(ctx.deps.guildId, positions, discordReason(ctx.actor, 'réordonnancement de rôles')),
  );
}

/** Attribue (`add`) ou retire un rôle ; hiérarchie du membre ciblé relue EN DIRECT. */
export async function setMemberRole(
  ctx: ManagerContext,
  p: { memberDiscordId: string; roleId: string; add: boolean; idempotencyKey: string },
) {
  if (!isSnowflake(p.memberDiscordId)) return failure(422, 'membre_invalide', 'Identifiant de membre invalide.');
  const role = roleOf(ctx, p.roleId);
  const member = await ctx.deps.discord.getGuildMember(ctx.deps.guildId, p.memberDiscordId);
  if (!member) return failure(404, 'membre_introuvable', 'Ce membre n’est pas sur le serveur.');
  const pos = new Map(ctx.roles.map((r) => [r.id, r.position]));
  let top = Number.NEGATIVE_INFINITY;
  for (const id of member.roles) top = Math.max(top, pos.get(id) ?? Number.NEGATIVE_INFINITY);
  const v = checkRoleAssign({
    guildId: ctx.deps.guildId,
    actor: ctx.roleActor,
    bot: ctx.roleBot,
    role: role ?? undefined,
    memberTopPosition: top,
    memberIsGuildOwner: ctx.guildOwnerId === p.memberDiscordId,
    protectedRoleIds: ctx.settings.protectedRoleIds,
    selfTarget: p.memberDiscordId === ctx.actor.discordId,
  });
  if (!v.ok) return failure(v.status, v.code, v.message);
  const has = member.roles.includes(p.roleId);
  if (p.add === has) return failure(409, 'deja_fait', p.add ? 'Le membre porte déjà ce rôle.' : 'Le membre ne porte pas ce rôle.');
  return runWrite(
    ctx,
    { area: 'MEMBER_ROLE', action: p.add ? 'add' : 'remove', targetId: p.roleId, idempotencyKey: p.idempotencyKey },
    () =>
      p.add
        ? ctx.deps.discord.addMemberRole(ctx.deps.guildId, p.memberDiscordId, p.roleId, discordReason(ctx.actor, 'attribution de rôle'))
        : ctx.deps.discord.removeMemberRole(ctx.deps.guildId, p.memberDiscordId, p.roleId, discordReason(ctx.actor, 'retrait de rôle')),
  );
}
