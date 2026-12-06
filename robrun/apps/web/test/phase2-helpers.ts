import { login, setup, type Env, type LoginResult } from './helpers';

export { login, setup, request } from './helpers';
export type { Env, LoginResult };

/** Rôles de la phase 2 : AUCUN n'existe dans l'environnement de base (aucune permission n'est accordée d'office). */
export const R = {
  VIEW: '710000000000000001', // members.view
  DETAIL: '710000000000000002', // members.view + members.details.view
  PROFILE: '710000000000000003', // profile.view + profile.update + dashboard.view
  ANN_VIEW: '710000000000000004', // announcements.view
  ANN_MANAGE: '710000000000000005', // announcements.view + create + update + archive
  SETTINGS_VIEW: '710000000000000006', // settings.view
  SETTINGS_MANAGE: '710000000000000007', // settings.view + settings.manage
  BOT: '710000000000000008', // bot.status.view
  TARGET: '710000000000000009', // aucune permission : sert uniquement au ciblage d'annonces
  ANN_CREATE: '710000000000000010', // announcements.create seul
} as const;

const GRANTS: Record<string, readonly string[]> = {
  [R.VIEW]: ['members.view'],
  [R.DETAIL]: ['members.view', 'members.details.view'],
  [R.PROFILE]: ['dashboard.view', 'profile.view', 'profile.update'],
  [R.ANN_VIEW]: ['announcements.view'],
  [R.ANN_MANAGE]: ['announcements.view', 'announcements.create', 'announcements.update', 'announcements.archive'],
  [R.SETTINGS_VIEW]: ['settings.view'],
  [R.SETTINGS_MANAGE]: ['settings.view', 'settings.manage'],
  [R.BOT]: ['bot.status.view'],
  [R.TARGET]: [],
  [R.ANN_CREATE]: ['announcements.create'],
};

export async function setupPhase2(): Promise<Env> {
  const env = await setup();
  const owner = env.deps.prisma;
  let position = 10;
  for (const [id, perms] of Object.entries(GRANTS)) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, position);
    await owner.discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: position++ } });
    if (perms.length) await owner.rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  return env;
}

let counter = 0;
/** Crée un membre sur le faux serveur et le connecte par le VRAI flux OAuth2 (jamais de contournement). */
export async function member(env: Env, username: string, roles: string[], extra: { globalName?: string } = {}) {
  const id = `82000000000000${String(++counter).padStart(4, '0')}`;
  env.fake.addMember({ id, username, roles, global_name: extra.globalName ?? null });
  const session = await login(env, id);
  if (!session.cookie) throw new Error(`connexion impossible pour ${username}: ${session.location}`);
  return { id, session };
}

/** Membre connu de la base (comme après une réconciliation) mais qui n'a jamais utilisé le site. */
export async function seedKnownMember(
  env: Env,
  p: { id: string; username: string; roleIds?: string[]; globalName?: string; inGuild?: boolean; joinedGuildAt?: Date; robPseudo?: string },
) {
  return env.deps.prisma.user.create({
    data: {
      discordId: p.id,
      username: p.username,
      globalName: p.globalName,
      inGuild: p.inGuild ?? true,
      roleIds: p.roleIds ?? [],
      rolesVerifiedAt: new Date(),
      joinedGuildAt: p.joinedGuildAt,
      robPseudo: p.robPseudo,
    },
  });
}

export const call = (s: LoginResult) => ({ cookie: s.cookie ?? undefined, csrf: s.csrf ?? undefined });

export async function json<T = Record<string, unknown>>(res: Response): Promise<T> {
  return (await res.json()) as T;
}
