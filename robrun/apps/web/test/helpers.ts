import { DiscordClient, loadWebConfig, type WebConfig } from '@robrun/core';
import { createPrisma } from '@robrun/db';
import { resetDb, testPrisma } from '../../../test-support/db';
import { noSleep, silentLogger } from '../../../test-support/noop';
import { FakeDiscord, GUILD_ID, OWNER_ID } from '../../../test-support/fake-discord';
import type { Deps } from '@/server/deps';
import { handleCallback, handleLogin } from '@/server/handlers/auth';
import { csrfTokenFor } from '@/server/security';
import { resetRateLimits } from '@/server/rate-limit';
import { SESSION_COOKIE, STATE_COOKIE } from '@/lib/constants';

let appPrisma: ReturnType<typeof createPrisma> | undefined;

export { GUILD_ID, OWNER_ID };
export const APP = 'http://localhost:3000';

export const ROLE_ADMIN = '700000000000000001'; // admin.access + permissions.manage + dashboard.view
export const ROLE_MEMBER = '700000000000000002'; // dashboard.view + profile.view
export const ROLE_AUDIT = '700000000000000003'; // audit.view
export const ROLE_MANAGER = '700000000000000004'; // admin.access + permissions.manage (sans audit.view)

export function webEnv(over: Record<string, string> = {}): Record<string, string> {
  return {
    NODE_ENV: 'test',
    DATABASE_URL: process.env.TEST_DATABASE_URL!,
    DISCORD_CLIENT_ID: '222222222222222222',
    DISCORD_CLIENT_SECRET: 'test-client-secret-0123456789',
    DISCORD_BOT_TOKEN: 'test-bot-token-0123456789-0123456789',
    DISCORD_GUILD_ID: GUILD_ID,
    DISCORD_REDIRECT_URI: `${APP}/api/auth/callback`,
    ADMIN_DISCORD_USER_ID: OWNER_ID,
    SESSION_SECRET: 's'.repeat(48),
    PRIVACY_ATTEST_KEY: 'test-attestation-key-0123456789abcdef',
    ...over,
  };
}

export interface Env {
  deps: Deps;
  fake: FakeDiscord;
  config: WebConfig;
  /** Avance l'horloge applicative (ms). */
  advance(ms: number): void;
}

export async function setup(over: Record<string, string> = {}): Promise<Env> {
  await resetDb();
  resetRateLimits();
  // Le site peut s'exécuter avec le rôle PostgreSQL RESTREINT (TEST_APP_DATABASE_URL, facultatif) : la préparation des
  // données ci-dessous reste faite par le propriétaire, mais tout le code applicatif passe par le rôle restreint.
  const owner = testPrisma();
  const prisma = process.env.TEST_APP_DATABASE_URL ? (appPrisma ??= createPrisma(process.env.TEST_APP_DATABASE_URL)) : owner;
  const fake = new FakeDiscord();
  const config = loadWebConfig(webEnv(over));
  let offset = 0;
  const deps: Deps = {
    config,
    prisma,
    discord: new DiscordClient({
      apiBase: config.discordApiBase,
      botToken: config.botToken,
      fetch: fake.fetch,
      sleep: noSleep,
      maxRetries: 0,
    }),
    logger: silentLogger,
    now: () => new Date(Date.now() + offset),
  };
  // Hiérarchie : Admin (4) > Gestionnaire (3) > Auditeur (2) > Membre (1).
  fake.addRole(ROLE_ADMIN, 'Admin', 4);
  fake.addRole(ROLE_MEMBER, 'Membre', 1);
  fake.addRole(ROLE_AUDIT, 'Auditeur', 2);
  fake.addRole(ROLE_MANAGER, 'Gestionnaire', 3);
  await owner.discordRole.createMany({
    data: [
      { id: ROLE_ADMIN, name: 'Admin', position: 4 },
      { id: ROLE_MEMBER, name: 'Membre', position: 1 },
      { id: ROLE_AUDIT, name: 'Auditeur', position: 2 },
      { id: ROLE_MANAGER, name: 'Gestionnaire', position: 3 },
    ],
  });
  const grant = (roleId: string, ...perms: string[]) =>
    owner.rolePermission.createMany({ data: perms.map((permission) => ({ roleId, permission })) });
  await grant(ROLE_ADMIN, 'dashboard.view', 'admin.access', 'permissions.manage', 'audit.view', 'profile.view');
  await grant(ROLE_MEMBER, 'dashboard.view', 'profile.view');
  await grant(ROLE_AUDIT, 'audit.view');
  await grant(ROLE_MANAGER, 'dashboard.view', 'admin.access', 'permissions.manage');
  return { deps, fake, config, advance: (ms) => void (offset += ms) };
}

export function request(
  path: string,
  init: { method?: string; cookie?: string; body?: unknown; csrf?: string; origin?: string | null; contentType?: string | null } = {},
): Request {
  const headers: Record<string, string> = {};
  if (init.cookie) headers.cookie = init.cookie;
  if (init.csrf) headers['x-csrf-token'] = init.csrf;
  if (init.origin !== null && (init.method ?? 'GET') !== 'GET') headers.origin = init.origin ?? APP;
  const hasBody = init.body !== undefined;
  if (hasBody && init.contentType !== null) headers['content-type'] = init.contentType ?? 'application/json';
  return new Request(`${APP}${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: hasBody ? (typeof init.body === 'string' ? init.body : JSON.stringify(init.body)) : undefined,
  });
}

export function cookiesOf(res: Response): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of res.headers.getSetCookie()) {
    const [pair] = c.split(';');
    const i = pair!.indexOf('=');
    out[pair!.slice(0, i)] = decodeURIComponent(pair!.slice(i + 1));
  }
  return out;
}

export interface LoginResult {
  response: Response;
  location: string;
  cookie: string | null;
  sessionToken: string | null;
  csrf: string | null;
}

/** Parcourt le flux complet : /login (state) -> /callback (code Discord factice). */
export async function login(
  env: Env,
  discordId: string,
  opts: { state?: string | null; stateCookie?: string | null } = {},
): Promise<LoginResult> {
  const start = await handleLogin(env.deps, request('/api/auth/login'));
  const authorize = new URL(start.headers.get('location')!);
  const state = authorize.searchParams.get('state')!;
  const stateCookie = cookiesOf(start)[STATE_COOKIE]!;
  const code = env.fake.issueCode(discordId);
  const qs = new URLSearchParams({ code });
  const sentState = opts.state === undefined ? state : opts.state;
  if (sentState !== null) qs.set('state', sentState);
  const cookieHeader = (opts.stateCookie === undefined ? stateCookie : opts.stateCookie)
    ? `${STATE_COOKIE}=${opts.stateCookie ?? stateCookie}`
    : '';
  const response = await handleCallback(env.deps, request(`/api/auth/callback?${qs}`, { cookie: cookieHeader || undefined }));
  const sessionToken = cookiesOf(response)[SESSION_COOKIE] ?? null;
  let csrf: string | null = null;
  if (sessionToken) {
    const s = await env.deps.prisma.session.findFirst({ orderBy: { createdAt: 'desc' } });
    csrf = s ? csrfTokenFor(env.config.sessionSecret, s.id) : null;
  }
  return {
    response,
    location: response.headers.get('location') ?? '',
    cookie: sessionToken ? `${SESSION_COOKIE}=${sessionToken}` : null,
    sessionToken,
    csrf,
  };
}

export const U_ADMIN = '800000000000000001';
export const U_MEMBER = '800000000000000002';
export const U_NOROLE = '800000000000000003';
export const U_OUTSIDER = '800000000000000004';
export const U_MANAGER = '800000000000000005';
export const U_MULTI = '800000000000000006';

export function seedMembers(env: Env) {
  env.fake.addMember({ id: U_ADMIN, username: 'admin', roles: [ROLE_ADMIN] });
  env.fake.addMember({ id: U_MEMBER, username: 'membre', roles: [ROLE_MEMBER] });
  env.fake.addMember({ id: U_NOROLE, username: 'sansrole', roles: [] });
  env.fake.addMember({ id: U_MANAGER, username: 'gestionnaire', roles: [ROLE_MANAGER] });
  env.fake.addMember({ id: U_MULTI, username: 'multi', roles: [ROLE_MEMBER, ROLE_AUDIT] });
  // U_OUTSIDER : compte Discord valide mais non membre du serveur.
}
