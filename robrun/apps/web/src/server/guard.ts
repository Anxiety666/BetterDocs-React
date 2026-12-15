import 'server-only';
import { hasAllPermissions, isSensitive, policyFor, resolveAccess, type PermissionKey } from '@robrun/core';
import type { User } from '@robrun/db';
import { SESSION_COOKIE } from '@/lib/constants';
import type { Deps } from './deps';
import { rateLimit } from './rate-limit';
import { clientIp, csrfTokenFor, csrfTokenFromRequest, ipLimit, isSameOrigin, parseCookies, safeEqual } from './security';
import { findValidSession } from './session';

export interface AuthContext {
  user: User;
  sessionId: string;
  sessionExpiresAt: Date;
  roleIds: string[];
  permissions: Set<PermissionKey>;
  isOwner: boolean;
  csrfToken: string;
}

export type AuthOutcome =
  | { status: 'ok'; ctx: AuthContext }
  | { status: 'unauthenticated'; hadCookie: boolean }
  | { status: 'forbidden'; reason: 'hors-serveur' | 'permission-insuffisante'; ctx?: AuthContext }
  | { status: 'unavailable' };

/**
 * Cœur de l'autorisation, utilisé par les pages ET les API. À chaque appel :
 *  1. la session est validée en base (expiration absolue + inactivité) ;
 *  2. les rôles sont revérifiés selon la fraîcheur exigée (60 s maximum, sans tolérance ; en direct si `fresh`) ;
 *  3. les permissions effectives sont recalculées depuis les rôles ACTUELS (jamais figées dans la session) ;
 *  4. TOUTES les permissions requises doivent être détenues.
 */
export async function authenticate(
  deps: Deps,
  cookieHeader: string | null,
  required: readonly PermissionKey[],
  opts: { fresh?: boolean; anyOf?: readonly PermissionKey[]; consider?: readonly PermissionKey[] } = {},
): Promise<AuthOutcome> {
  const token = parseCookies(cookieHeader)[SESSION_COOKIE];
  if (!token) return { status: 'unauthenticated', hadCookie: false };

  const session = await findValidSession(deps, token);
  if (!session) return { status: 'unauthenticated', hadCookie: true };

  const access = await resolveAccess(
    {
      prisma: deps.prisma,
      discord: deps.discord,
      guildId: deps.config.guildId,
      ownerDiscordIds: deps.config.adminDiscordUserIds,
      logger: deps.logger,
      now: deps.now,
    },
    session.userId,
    policyFor(
      // La fraîcheur exigée tient compte de TOUTES les permissions candidates (la plus sensible l'emporte).
      [...required, ...(opts.anyOf ?? []), ...(opts.consider ?? [])],
      { permissionsMaxAgeSeconds: deps.config.permissionsMaxAgeSeconds, sensitiveMaxAgeSeconds: deps.config.sensitiveMaxAgeSeconds },
      opts,
    ),
  );

  if (access.status === 'unverifiable') return { status: 'unavailable' };
  if (access.status === 'not_in_guild') {
    await deps.prisma.session.deleteMany({ where: { userId: session.userId } });
    return { status: 'forbidden', reason: 'hors-serveur' };
  }

  const ctx: AuthContext = {
    user: access.user,
    sessionId: session.id,
    sessionExpiresAt: session.expiresAt,
    roleIds: access.roleIds,
    permissions: access.permissions,
    isOwner: access.isOwner,
    csrfToken: csrfTokenFor(deps.config.sessionSecret, session.id),
  };
  const anyOk = !opts.anyOf?.length || opts.anyOf.some((k) => ctx.permissions.has(k));
  if (!hasAllPermissions(ctx.permissions, required) || !anyOk) return { status: 'forbidden', reason: 'permission-insuffisante', ctx };
  return { status: 'ok', ctx };
}

// ---------------------------------------------------------------------------- API

export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

export function apiError(status: number, code: string, message: string, headers: Record<string, string> = {}): Response {
  return jsonResponse({ erreur: code, message }, status, headers);
}

export interface ApiGuardOptions {
  required: readonly PermissionKey[];
  /** En plus de `required` : au moins UNE de ces permissions est exigée (vide = aucune exigence supplémentaire). */
  anyOf?: readonly PermissionKey[];
  /**
   * Permissions NON exigées mais dont la route tient compte pour filtrer sa réponse (ex. champs détaillés) : leur fraîcheur est
   * contrôlée comme celle des permissions exigées, pour qu'un rôle retiré ne continue pas à ouvrir des données sensibles.
   */
  consider?: readonly PermissionKey[];
  /** Requête modifiante : contrôle d'origine + jeton CSRF obligatoires. */
  mutate?: boolean;
  /** Force la vérification Discord EN DIRECT même sans écriture (lecture de données personnelles complètes : export, simulation). */
  fresh?: boolean;
  /** Limite par utilisateur authentifié (en plus de la limite par IP). */
  userLimit?: { name: string; limit: number; windowMs: number };
}

export type ApiGuardResult = { ok: true; ctx: AuthContext; ip: string } | { ok: false; response: Response };

/** Garde commune de toutes les routes API privées. Ordre : débit IP -> origine -> session/permissions -> CSRF -> débit utilisateur. */
export async function guardApi(deps: Deps, req: Request, opts: ApiGuardOptions): Promise<ApiGuardResult> {
  const ip = clientIp(req, deps.config);
  const ipRate = await rateLimit(deps, `api:ip:${ip}`, ipLimit(ip, 240), 60_000);
  if (!ipRate.allowed) {
    return {
      ok: false,
      response: apiError(429, 'trop_de_requetes', 'Trop de requêtes. Réessayez plus tard.', {
        'retry-after': String(ipRate.retryAfterSeconds),
      }),
    };
  }

  if (opts.mutate && !isSameOrigin(req, deps.config.appOrigin)) {
    return { ok: false, response: apiError(403, 'origine_invalide', 'Requête refusée : origine non autorisée.') };
  }

  // Action modifiante portant sur du sensible : vérification Discord EN DIRECT juste avant d'agir (pas de cache).
  const fresh = Boolean(opts.fresh) || (Boolean(opts.mutate) && [...opts.required, ...(opts.anyOf ?? [])].some(isSensitive));
  const outcome = await authenticate(deps, req.headers.get('cookie'), opts.required, { fresh, anyOf: opts.anyOf, consider: opts.consider });
  switch (outcome.status) {
    case 'unauthenticated':
      return { ok: false, response: apiError(401, 'non_authentifie', 'Authentification requise.') };
    case 'unavailable':
      return {
        ok: false,
        response: apiError(
          503,
          'verification_impossible',
          'Vos permissions ne peuvent pas être vérifiées pour le moment. Aucun privilège n’est accordé.',
          { 'retry-after': '30' },
        ),
      };
    case 'forbidden':
      return { ok: false, response: apiError(403, 'acces_refuse', "Vous n'avez pas la permission d'effectuer cette action.") };
    case 'ok':
      break;
  }
  const { ctx } = outcome;

  if (opts.mutate) {
    const sent = csrfTokenFromRequest(req);
    if (!sent || !safeEqual(sent, ctx.csrfToken)) {
      return { ok: false, response: apiError(403, 'csrf_invalide', 'Jeton CSRF manquant ou invalide.') };
    }
  }

  if (opts.userLimit) {
    const r = await rateLimit(deps, `api:${opts.userLimit.name}:${ctx.user.id}`, opts.userLimit.limit, opts.userLimit.windowMs);
    if (!r.allowed) {
      return {
        ok: false,
        response: apiError(429, 'trop_de_requetes', 'Trop de requêtes. Réessayez plus tard.', {
          'retry-after': String(r.retryAfterSeconds),
        }),
      };
    }
  }
  return { ok: true, ctx, ip };
}
