import type { Prisma, PrismaClient, User } from '@robrun/db';
import { avatarUrl, isSnowflake } from '../discord/snowflake';
import { isPrincipalAdmin } from '../principal-admins';
import { PERMISSION_KEYS, type PermissionKey } from '../permissions/catalog';
import { explainPermissions } from '../permissions/evaluate';

/** Tris autorisés pour tout lecteur de la liste (`members.view`). */
export const BASIC_MEMBER_SORTS = ['discord', 'rob'] as const;
/** Tris qui révèlent des données détaillées (`members.details.view` obligatoire). */
export const DETAIL_MEMBER_SORTS = ['joined', 'firstLogin', 'lastLogin'] as const;
export const MEMBER_SORTS = [...BASIC_MEMBER_SORTS, ...DETAIL_MEMBER_SORTS] as const;
export type MemberSort = (typeof MEMBER_SORTS)[number];
export const MEMBER_STATUSES = ['present', 'left', 'all'] as const;
export type MemberStatusFilter = (typeof MEMBER_STATUSES)[number];
export const MEMBER_USAGES = ['all', 'profile', 'never'] as const;
export type MemberUsageFilter = (typeof MEMBER_USAGES)[number];

export const MAX_PAGE_SIZE = 100;
export const MAX_SEARCH_LENGTH = 64;

export interface MemberQuery {
  q?: string;
  roleId?: string;
  status: MemberStatusFilter;
  usage: MemberUsageFilter;
  sort: MemberSort;
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

export interface MemberRoleDto {
  id: string;
  name: string;
  color: number;
}

/** Données visibles avec `members.view`. */
export interface MemberDto {
  id: string;
  displayName: string;
  username: string;
  /**
   * URL d'avatar construite côté serveur (hash validé). Elle contient l'identifiant Discord (c'est le format public du CDN
   * Discord) : le champ `discordId` est réservé aux détenteurs du droit, mais l'ID reste déductible de cette URL.
   */
  avatarUrl: string;
  robPseudo: string | null;
  roles: MemberRoleDto[];
  /** Présent sur le serveur Discord (selon la dernière synchronisation). */
  inGuild: boolean;
  /** A déjà ouvert une session sur le site (dispose d'un profil) ; faux = membre du serveur qui n'a jamais utilisé le site. */
  hasProfile: boolean;
}

/** Données supplémentaires, UNIQUEMENT avec `members.details.view`. */
export interface MemberDetailDto extends MemberDto {
  discordId: string;
  bio: string | null;
  joinedGuildAt: string | null;
  firstLoginAt: string | null;
  lastLoginAt: string | null;
  rolesVerifiedAt: string | null;
  permissions: { key: PermissionKey; viaOwner: boolean; roleIds: string[] }[];
}

export interface MemberPage {
  members: MemberDto[] | MemberDetailDto[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export function allowedSorts(canSeeDetails: boolean): readonly MemberSort[] {
  return canSeeDetails ? MEMBER_SORTS : BASIC_MEMBER_SORTS;
}

type RoleWithPosition = MemberRoleDto & { position: number };

async function roleLookup(prisma: PrismaClient, roleIds: readonly string[]): Promise<Map<string, RoleWithPosition>> {
  if (roleIds.length === 0) return new Map();
  const roles = await prisma.discordRole.findMany({
    where: { id: { in: [...new Set(roleIds)] }, deletedAt: null },
    select: { id: true, name: true, color: true, position: true },
  });
  return new Map(roles.map((r) => [r.id, r]));
}

function rolesOf(user: Pick<User, 'roleIds'>, lookup: Map<string, RoleWithPosition>): MemberRoleDto[] {
  // Rôles inconnus ou supprimés (cache en retard) : ignorés, jamais affichés avec un identifiant brut.
  return user.roleIds
    .map((id) => lookup.get(id))
    .filter((r): r is RoleWithPosition => r !== undefined)
    .sort((a, b) => b.position - a.position)
    .map(({ id, name, color }) => ({ id, name, color }));
}

function toBase(user: User, lookup: Map<string, RoleWithPosition>): MemberDto {
  return {
    id: user.id,
    displayName: nonEmpty(user.globalName) ?? user.username,
    username: user.username,
    avatarUrl: avatarUrl(user.discordId, user.avatar, 128),
    robPseudo: user.robPseudo,
    roles: rolesOf(user, lookup),
    inGuild: user.inGuild,
    hasProfile: user.firstLoginAt !== null,
  };
}

const nonEmpty = (v: string | null): string | null => {
  const t = v?.trim();
  return t === undefined || t === '' ? null : t;
};

const iso = (d: Date | null): string | null => d?.toISOString() ?? null;

export async function listMembers(prisma: PrismaClient, query: MemberQuery, canSeeDetails: boolean): Promise<MemberPage> {
  // Un tri sur une donnée détaillée est refusé aux lecteurs sans le droit (le classement lui-même révélerait la donnée).
  const sort = allowedSorts(canSeeDetails).includes(query.sort) ? query.sort : 'discord';
  const pageSize = Math.min(Math.max(1, query.pageSize), MAX_PAGE_SIZE);
  const page = Math.max(1, query.page);

  const and: Prisma.UserWhereInput[] = [];
  if (query.status === 'present') and.push({ inGuild: true });
  if (query.status === 'left') and.push({ inGuild: false });
  if (query.usage === 'profile') and.push({ firstLoginAt: { not: null } });
  if (query.usage === 'never') and.push({ firstLoginAt: null });
  if (query.roleId) and.push({ roleIds: { has: query.roleId } });
  const q = query.q?.trim().slice(0, MAX_SEARCH_LENGTH);
  if (q) {
    const or: Prisma.UserWhereInput[] = [
      { username: { contains: q, mode: 'insensitive' } },
      { globalName: { contains: q, mode: 'insensitive' } },
      { robPseudo: { contains: q, mode: 'insensitive' } },
    ];
    // La recherche par identifiant Discord révélerait l'existence d'un ID : réservée à ceux qui le voient.
    if (canSeeDetails && isSnowflake(q)) or.push({ discordId: q });
    and.push({ OR: or });
  }
  const where: Prisma.UserWhereInput = and.length ? { AND: and } : {};

  const dir = query.dir === 'desc' ? 'desc' : 'asc';
  const nulls = { sort: dir, nulls: 'last' } as const;
  const orderBy: Prisma.UserOrderByWithRelationInput[] =
    sort === 'rob'
      ? [{ robPseudo: nulls }, { username: 'asc' }]
      : sort === 'joined'
        ? [{ joinedGuildAt: nulls }, { username: 'asc' }]
        : sort === 'firstLogin'
          ? [{ firstLoginAt: nulls }, { username: 'asc' }]
          : sort === 'lastLogin'
            ? [{ lastLoginAt: nulls }, { username: 'asc' }]
            : [{ username: dir }];
  orderBy.push({ id: 'asc' });

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({ where, orderBy, skip: (page - 1) * pageSize, take: pageSize }),
  ]);
  const lookup = await roleLookup(
    prisma,
    users.flatMap((u) => u.roleIds),
  );
  const members = users.map((u) => (canSeeDetails ? toDetail(u, lookup, undefined) : toBase(u, lookup)));
  return { members: members, total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

function toDetail(
  user: User,
  lookup: Map<string, RoleWithPosition>,
  permissions: MemberDetailDto['permissions'] | undefined,
): MemberDetailDto {
  return {
    ...toBase(user, lookup),
    discordId: user.discordId,
    bio: user.bio,
    joinedGuildAt: iso(user.joinedGuildAt),
    firstLoginAt: iso(user.firstLoginAt),
    lastLoginAt: iso(user.lastLoginAt),
    rolesVerifiedAt: iso(user.rolesVerifiedAt),
    permissions: permissions ?? [],
  };
}

/**
 * Fiche d'un membre. Avec `detail`, y compris les permissions effectives (calculées d'après les rôles en cache : « dernier état
 * connu », pas une vérification en direct).
 */
export async function getMember(
  prisma: PrismaClient,
  id: string,
  opts: { detail: boolean; ownerDiscordIds?: readonly string[] },
): Promise<MemberDto | MemberDetailDto | null> {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return null;
  const lookup = await roleLookup(prisma, user.roleIds);
  if (!opts.detail) return toBase(user, lookup);

  const isOwner = user.inGuild && isPrincipalAdmin(opts.ownerDiscordIds ?? [], user.discordId);
  const grants =
    user.inGuild && user.roleIds.length
      ? await prisma.rolePermission.findMany({
          where: { roleId: { in: user.roleIds }, role: { deletedAt: null } },
          select: { roleId: true, permission: true },
        })
      : [];
  const explained = explainPermissions({ roleIds: user.inGuild ? user.roleIds : [], grants, isOwner });
  const permissions = PERMISSION_KEYS.filter((k) => explained.has(k)).map((key) => {
    const e = explained.get(key)!;
    return { key, viaOwner: e.viaOwner, roleIds: e.roleIds };
  });
  return toDetail(user, lookup, permissions);
}

/** Rôles proposés comme filtres (rôles existants du serveur, du plus haut au plus bas). */
export async function listFilterRoles(prisma: PrismaClient): Promise<MemberRoleDto[]> {
  const roles = await prisma.discordRole.findMany({ where: { deletedAt: null }, orderBy: [{ position: 'desc' }, { name: 'asc' }] });
  return roles.map((r) => ({ id: r.id, name: r.name, color: r.color }));
}
