import { FORBIDDEN_FOR_SITE, ALL_BITS, bitOf, dangerOf, decodeBits, diffBits, hasBit, parseBits, type DecodedBit } from './bits';
import type { DiscordRoleData } from '../discord/types';

/**
 * Règles de gestion des rôles Discord du SERVER MANAGER (pures, sans base ni réseau) — SEUL endroit où elles sont définies.
 * La hiérarchie appliquée est celle de Discord : strictement supérieure à la cible pour le bot ET pour l'administrateur du site.
 */
export interface RoleActor {
  /** Administrateur principal (configuration serveur) : hors hiérarchie du SITE, jamais hors hiérarchie de DISCORD pour le bot. */
  isOwner: boolean;
  /** Droits Discord effectifs de l'administrateur (rôles du serveur). */
  discordPerms: bigint;
  topPosition: number;
}

export interface RoleBot {
  discordPerms: bigint;
  topPosition: number;
}

export interface RoleRefusal {
  ok: false;
  status: number;
  code: string;
  message: string;
}
export type RoleVerdict = { ok: true } | RoleRefusal;

const refuse = (status: number, code: string, message: string): RoleRefusal => ({ ok: false, status, code, message });

const MANAGE_ROLES = bitOf('MANAGE_ROLES');
const ADMINISTRATOR = bitOf('ADMINISTRATOR');
const MENTION_EVERYONE = bitOf('MENTION_EVERYONE');
const VIEW_CHANNEL = bitOf('VIEW_CHANNEL');

const canManageRoles = (perms: bigint): boolean => hasBit(perms, MANAGE_ROLES) || hasBit(perms, ADMINISTRATOR);
const effective = (perms: bigint): bigint => (hasBit(perms, ADMINISTRATOR) ? ALL_BITS : perms);

export interface RoleEditInput {
  guildId: string;
  actor: RoleActor;
  bot: RoleBot;
  /** Rôle ciblé (absent pour une création). */
  target: DiscordRoleData | null;
  /** Masque demandé après modification (absent = inchangé). */
  newPermissions?: string | undefined;
  /** Rôles protégés par l'administrateur principal (liste de configuration du SERVER MANAGER). */
  protectedRoleIds: readonly string[];
  action: 'create' | 'update' | 'delete' | 'reorder';
}

/** Droits qu'un acteur peut accorder : jamais ceux qu'il ne possède pas, jamais Administrateur (le site n'en accorde pas). */
export function grantableMask(actor: RoleActor): bigint {
  return effective(actor.discordPerms) & ~FORBIDDEN_FOR_SITE;
}

export function checkRoleEdit(i: RoleEditInput): RoleVerdict {
  if (!canManageRoles(i.actor.discordPerms))
    return refuse(403, 'acteur_sans_droit_discord', 'Vous n’avez pas le droit Discord « Gérer les rôles ».');
  if (!canManageRoles(i.bot.discordPerms)) return refuse(403, 'bot_sans_droit', 'Le bot n’a pas le droit Discord « Gérer les rôles ».');
  const t = i.target;
  if (i.action !== 'create' && !t) return refuse(404, 'role_introuvable', 'Ce rôle n’existe pas.');
  if (t) {
    if (t.id === i.guildId) {
      if (i.action !== 'update') return refuse(422, 'role_everyone', 'Le rôle @everyone ne peut être ni supprimé ni déplacé.');
      if (!i.actor.isOwner)
        return refuse(403, 'everyone_reserve', 'Seul un administrateur principal peut modifier les droits de @everyone.');
    } else {
      if (t.managed) return refuse(422, 'role_gere', 'Ce rôle est géré par une intégration : Discord interdit de le modifier.');
      if (i.bot.topPosition <= t.position)
        return refuse(403, 'hierarchie_bot', 'Le rôle du bot n’est pas au-dessus de ce rôle : Discord refuserait l’action.');
      if (!i.actor.isOwner && i.actor.topPosition <= t.position)
        return refuse(403, 'hierarchie_acteur', 'Ce rôle est au même niveau ou au-dessus de votre rôle le plus élevé.');
      if (i.protectedRoleIds.includes(t.id) && !i.actor.isOwner)
        return refuse(403, 'role_protege', 'Ce rôle est protégé : seul un administrateur principal peut le modifier.');
      if (dangerOf(parseBits(t.permissions)) === 'critique' && !i.actor.isOwner && i.action !== 'update')
        return refuse(
          403,
          'role_critique',
          'Ce rôle porte un droit critique : seul un administrateur principal peut le supprimer ou le déplacer.',
        );
    }
  }
  if (i.newPermissions !== undefined) {
    const want = parseBits(i.newPermissions);
    if (hasBit(want, FORBIDDEN_FOR_SITE))
      return refuse(422, 'administrateur_interdit', 'Le site n’accorde jamais le droit Administrateur à un rôle.');
    const before = t ? parseBits(t.permissions) : 0n;
    const added = want & ~before;
    const notHeld = added & ~grantableMask(i.actor);
    if (notHeld !== 0n)
      return refuse(
        403,
        'escalade_refusee',
        `Vous ne pouvez pas accorder des droits que vous ne possédez pas : ${decodeBits(notHeld)
          .map((d) => d.label)
          .join(', ')}.`,
      );
    if ((added & ~effective(i.bot.discordPerms)) !== 0n)
      return refuse(403, 'bot_sans_droit', 'Le bot ne possède pas certains droits demandés : Discord refuserait l’opération.');
    if (!i.actor.isOwner && decodeBits(added).some((d) => d.danger === 'critique'))
      return refuse(
        403,
        'droit_critique',
        'Ajouter un droit critique (Gérer les rôles, Gérer le serveur) exige un administrateur principal.',
      );
  }
  return { ok: true };
}

export interface RolePreview {
  added: DecodedBit[];
  removed: DecodedBit[];
  danger: 'normal' | 'sensible' | 'critique';
  affectedMembers: number;
  warnings: string[];
}

/** Aperçu des conséquences d'une modification de droits (sans écriture). */
export function previewRoleChange(p: {
  before: string | undefined;
  after: string;
  memberRoleIds: readonly (readonly string[])[];
  roleId: string;
}): RolePreview {
  const a = parseBits(p.before);
  const after = parseBits(p.after);
  const added = decodeBits(after & ~a);
  const removed = decodeBits(a & ~after);
  const affectedMembers = p.memberRoleIds.filter((r) => r.includes(p.roleId)).length;
  const warnings: string[] = [];
  if (added.some((d) => d.danger === 'critique')) warnings.push('Un droit critique est ajouté.');
  if (hasBit(after & ~a, MENTION_EVERYONE)) warnings.push('Le rôle pourra mentionner tout le monde.');
  if (hasBit(a & ~after, VIEW_CHANNEL)) warnings.push('Le rôle ne verra plus les salons par défaut.');
  if (affectedMembers > 0 && (added.length > 0 || removed.length > 0))
    warnings.push(`${affectedMembers} membre(s) portent ce rôle et seront concernés.`);
  return { added, removed, danger: dangerOf(after), affectedMembers, warnings };
}

/** Comparateur de deux rôles. */
export function compareRoles(a: DiscordRoleData, other: DiscordRoleData) {
  return {
    a: { id: a.id, name: a.name },
    b: { id: other.id, name: other.name },
    ...diffBits(parseBits(a.permissions), parseBits(other.permissions)),
  };
}

export interface AssignInput {
  guildId: string;
  actor: RoleActor;
  bot: RoleBot;
  role: DiscordRoleData | undefined;
  /** Position du rôle le plus élevé du membre ciblé. */
  memberTopPosition: number;
  memberIsGuildOwner: boolean;
  protectedRoleIds: readonly string[];
  /** Le membre ciblé est l'acteur lui-même (auto-attribution = élévation potentielle). */
  selfTarget: boolean;
}

/** Attribution ou retrait d'un rôle à un membre. */
export function checkRoleAssign(i: AssignInput): RoleVerdict {
  if (!canManageRoles(i.actor.discordPerms))
    return refuse(403, 'acteur_sans_droit_discord', 'Vous n’avez pas le droit Discord « Gérer les rôles ».');
  if (!canManageRoles(i.bot.discordPerms)) return refuse(403, 'bot_sans_droit', 'Le bot n’a pas le droit Discord « Gérer les rôles ».');
  const r = i.role;
  if (!r) return refuse(404, 'role_introuvable', 'Ce rôle n’existe pas.');
  if (r.id === i.guildId) return refuse(422, 'role_everyone', 'Le rôle @everyone ne s’attribue pas.');
  if (r.managed) return refuse(422, 'role_gere', 'Ce rôle est géré par une intégration.');
  if (i.memberIsGuildOwner) return refuse(403, 'proprietaire', 'Les rôles du propriétaire du serveur ne se modifient pas ici.');
  if (i.bot.topPosition <= r.position) return refuse(403, 'hierarchie_bot', 'Le rôle du bot n’est pas au-dessus de ce rôle.');
  if (!i.actor.isOwner && i.actor.topPosition <= r.position)
    return refuse(403, 'hierarchie_acteur', 'Ce rôle est au même niveau ou au-dessus de votre rôle le plus élevé.');
  if (i.bot.topPosition <= i.memberTopPosition)
    return refuse(403, 'membre_hierarchie_bot', 'Le membre est au même niveau ou au-dessus du bot : Discord refuserait.');
  if (!i.actor.isOwner && i.actor.topPosition <= i.memberTopPosition)
    return refuse(403, 'membre_hierarchie_acteur', 'Ce membre est au même niveau ou au-dessus de votre rôle le plus élevé.');
  if (i.protectedRoleIds.includes(r.id) && !i.actor.isOwner)
    return refuse(403, 'role_protege', 'Ce rôle est protégé : seul un administrateur principal peut l’attribuer.');
  const perms = parseBits(r.permissions);
  if (dangerOf(perms) === 'critique' && !i.actor.isOwner)
    return refuse(403, 'role_critique', 'Ce rôle porte un droit critique : seul un administrateur principal l’attribue.');
  if (i.selfTarget && !i.actor.isOwner && (perms & ~grantableMask(i.actor)) !== 0n)
    return refuse(403, 'auto_elevation', 'Vous ne pouvez pas vous attribuer un rôle plus puissant que vos propres droits.');
  return { ok: true };
}

/** Rôles proposables en auto-attribution (menus d'intégration) : jamais critiques ni sensibles, jamais gérés, sous le bot. */
export function isSelfAssignableRole(r: DiscordRoleData, guildId: string, botTop: number): boolean {
  if (r.id === guildId || r.managed || r.position >= botTop) return false;
  return dangerOf(parseBits(r.permissions)) === 'normal';
}
