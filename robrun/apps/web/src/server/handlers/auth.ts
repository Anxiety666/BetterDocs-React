import 'server-only';
import {
  applyMemberState,
  isExcluded,
  computeEffectivePermissions,
  isPrincipalAdmin,
  snapshotFromMember,
  writeAudit,
  DiscordApiError,
  DiscordUnavailableError,
} from '@robrun/core';
import { STATE_COOKIE, SESSION_COOKIE } from '@/lib/constants';
import type { Deps } from '../deps';
import { rateLimit } from '../rate-limit';
import {
  clearedCookie,
  clientIp,
  csrfTokenFor,
  csrfTokenFromRequest,
  ipLimit,
  isSameOrigin,
  parseCookies,
  randomToken,
  safeEqual,
  serializeCookie,
} from '../security';
import { createSession, destroySessionByToken, findValidSession } from '../session';

const SCOPES = ['identify', 'guilds.members.read'] as const;
const STATE_TTL_SECONDS = 600;

function redirect(deps: Deps, path: string, cookies: string[] = []): Response {
  // Referrer-Policy : le `code` et le `state` du retour OAuth2 ne doivent jamais fuiter via l'en-tête Referer.
  const headers = new Headers({
    Location: `${deps.config.appOrigin}${path}`,
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  });
  // nosemgrep: robrun-set-cookie-header-manual -- `cookies` vient exclusivement de serializeCookie (HttpOnly, SameSite=Lax, Secure).
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 303, headers });
}

/** GET /api/auth/login — démarre le flux Authorization Code avec un `state` aléatoire lié au navigateur. */
export async function handleLogin(deps: Deps, req: Request): Promise<Response> {
  const ip = clientIp(req, deps.config);
  if (!(await rateLimit(deps, `login:${ip}`, ipLimit(ip, 20), 60_000)).allowed) return redirect(deps, '/connexion?erreur=trop-de-requetes');

  const state = randomToken(32);
  const url = new URL(deps.config.discordAuthorizeUrl);
  url.searchParams.set('client_id', deps.config.clientId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', deps.config.redirectUri);
  url.searchParams.set('scope', SCOPES.join(' '));
  url.searchParams.set('state', state);

  const headers = new Headers({ Location: url.toString(), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  // nosemgrep: robrun-set-cookie-header-manual -- valeur produite par serializeCookie (HttpOnly, SameSite=Lax, Secure).
  headers.append(
    'Set-Cookie',
    serializeCookie(STATE_COOKIE, state, { maxAgeSeconds: STATE_TTL_SECONDS, secure: deps.config.isProduction }),
  );
  return new Response(null, { status: 303, headers });
}

/** GET /api/auth/callback — valide le state, échange le code, vérifie l'appartenance au serveur, calcule les droits. */
export async function handleCallback(deps: Deps, req: Request): Promise<Response> {
  const secure = deps.config.isProduction;
  const clearState = clearedCookie(STATE_COOKIE, secure);
  const ip = clientIp(req, deps.config);
  const fail = (code: string) => redirect(deps, `/connexion?erreur=${code}`, [clearState]);

  if (!(await rateLimit(deps, `callback:${ip}`, ipLimit(ip, 20), 60_000)).allowed) return fail('trop-de-requetes');

  const url = new URL(req.url);
  const params = url.searchParams;

  // 1. Validation du `state` (anti-CSRF du flux OAuth2) : AVANT toute autre chose, y compris le traitement d'erreur Discord.
  const expected = parseCookies(req.headers.get('cookie'))[STATE_COOKIE];
  const received = params.get('state');
  if (!expected || !received || !safeEqual(expected, received)) {
    // Journalisé avec parcimonie : un flot de faux retours ne doit pas pouvoir remplir le journal d'audit.
    if ((await rateLimit(deps, `audit:state_invalid:${ip}`, ipLimit(ip, 3), 60_000)).allowed) {
      await writeAudit(deps.prisma, { category: 'AUTH', action: 'login.state_invalid', ip }).catch(() => undefined);
    }
    return fail('state-invalide');
  }

  if (params.get('error')) return fail('annule'); // ex. access_denied : l'utilisateur a refusé
  const code = params.get('code');
  if (!code || code.length > 512) return fail('echec-connexion');

  try {
    // 2. Échange du code (flux Authorization Code, secret client côté serveur uniquement).
    const token = await deps.discord.exchangeCode({
      clientId: deps.config.clientId,
      clientSecret: deps.config.clientSecret,
      code,
      redirectUri: deps.config.redirectUri,
    });
    const accessToken = token.access_token;

    let user, member;
    try {
      // 3. Identité (scope identify) puis appartenance + rôles (scope guilds.members.read).
      user = await deps.discord.getCurrentUser(accessToken);
      member = await deps.discord.getCurrentUserGuildMember(accessToken, deps.config.guildId);
    } finally {
      // Les jetons des utilisateurs ne sont jamais conservés : révocation immédiate, au mieux.
      deps.discord
        .revokeToken({ clientId: deps.config.clientId, clientSecret: deps.config.clientSecret, token: accessToken })
        .catch(() => undefined);
    }

    // Droit à l'effacement exercé : aucune donnée n'est recréée ni journalisée (ni identité, ni IP) pour cet identifiant.
    if (await isExcluded(deps.prisma, user.id)) return redirect(deps, '/acces-refuse?raison=donnees-effacees', [clearState]);

    if (!member) {
      await writeAudit(deps.prisma, {
        category: 'AUTH',
        action: 'login.denied',
        actorDiscordId: user.id,
        actorName: user.username,
        details: { raison: 'hors-serveur' },
        ip,
      });
      // Un ancien membre ne doit conserver ni droits ni sessions.
      await deps.prisma.user.updateMany({
        where: { discordId: user.id, inGuild: true },
        data: { inGuild: false, roleIds: [], leftGuildAt: deps.now() },
      });
      await deps.prisma.user.updateMany({ where: { discordId: user.id, inGuild: false }, data: { roleIds: [] } });
      await deps.prisma.session.deleteMany({ where: { user: { discordId: user.id } } });
      return redirect(deps, '/acces-refuse?raison=hors-serveur', [clearState]);
    }
    if (member.user && member.user.id !== user.id) throw new DiscordUnavailableError('Incohérence entre identité et membre');

    const snap = snapshotFromMember({ ...member, user: member.user ?? user }, user.id);
    if (!snap) throw new DiscordUnavailableError('Membre invalide');
    const stored = await applyMemberState(deps.prisma, snap, { guildId: deps.config.guildId, now: deps.now(), isLogin: true });
    if (!stored) throw new Error('Enregistrement du membre impossible');

    // 4. Calcul des permissions à partir des rôles ACTUELS.
    const grants = stored.roleIds.length
      ? await deps.prisma.rolePermission.findMany({
          where: { roleId: { in: stored.roleIds }, role: { deletedAt: null } },
          select: { roleId: true, permission: true },
        })
      : [];
    const permissions = computeEffectivePermissions({
      roleIds: stored.roleIds,
      grants,
      isOwner: isPrincipalAdmin(deps.config.adminDiscordUserIds, stored.discordId),
    });

    // 5. Autoriser ou refuser selon les permissions.
    if (permissions.size === 0) {
      await writeAudit(deps.prisma, {
        category: 'AUTH',
        action: 'login.denied',
        actorDiscordId: stored.discordId,
        actorName: stored.username,
        details: { raison: 'aucune-permission' },
        ip,
      });
      return redirect(deps, '/acces-refuse?raison=aucune-permission', [clearState]);
    }

    // Nouvelle session à chaque connexion (jeton neuf : pas de fixation de session) ; l'éventuelle session précédente du navigateur est révoquée.
    const previous = parseCookies(req.headers.get('cookie'))[SESSION_COOKIE];
    if (previous) await destroySessionByToken(deps, previous);
    const session = await createSession(deps, stored.id, req.headers.get('user-agent'));
    await writeAudit(deps.prisma, {
      category: 'AUTH',
      action: 'login.success',
      actorDiscordId: stored.discordId,
      actorName: stored.username,
      details: { permissions: permissions.size },
      ip,
    });

    return redirect(deps, '/', [
      clearState,
      serializeCookie(SESSION_COOKIE, session.token, { maxAgeSeconds: deps.config.sessionMaxAgeMs / 1000, secure }),
    ]);
  } catch (err) {
    if (err instanceof DiscordUnavailableError) {
      deps.logger.warn('Connexion impossible : Discord indisponible', { error: err });
      return fail('discord-indisponible');
    }
    if (err instanceof DiscordApiError) {
      deps.logger.warn('Connexion refusée par Discord', { status: err.status });
      return fail('echec-connexion');
    }
    deps.logger.error('Erreur inattendue pendant la connexion', { error: err });
    return fail('echec-connexion');
  }
}

/** POST /api/auth/logout — révoque la session côté serveur et efface le cookie. */
export async function handleLogout(deps: Deps, req: Request): Promise<Response> {
  if (!isSameOrigin(req, deps.config.appOrigin)) {
    return new Response('Origine non autorisée', { status: 403, headers: { 'Cache-Control': 'no-store' } });
  }
  const token = parseCookies(req.headers.get('cookie'))[SESSION_COOKIE];
  const cleared = clearedCookie(SESSION_COOKIE, deps.config.isProduction);
  if (token) {
    const session = await findValidSession(deps, token);
    if (session) {
      let field: string | null = null;
      const ct = req.headers.get('content-type') ?? '';
      if (ct.includes('application/x-www-form-urlencoded') || ct.includes('multipart/form-data')) {
        const value = (await req.formData().catch(() => null))?.get('csrf');
        field = typeof value === 'string' && value ? value : null;
      }
      const sent = csrfTokenFromRequest(req, field);
      if (!sent || !safeEqual(sent, csrfTokenFor(deps.config.sessionSecret, session.id))) {
        return new Response('Jeton CSRF invalide', { status: 403, headers: { 'Cache-Control': 'no-store' } });
      }
      await deps.prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
      await writeAudit(deps.prisma, {
        category: 'AUTH',
        action: 'logout',
        actorDiscordId: session.user.discordId,
        actorName: session.user.username,
        ip: clientIp(req, deps.config),
      });
    }
  }
  const done = redirect(deps, '/connexion', [cleared]);
  // Confidentialité du cache : le navigateur vide le cache HTTP et les stockages du site (dont les caches du service worker) à la
  // déconnexion ; sous Safari (non pris en charge) le client envoie aussi l'ordre de purge au service worker (pwa-register.tsx).
  done.headers.set('Clear-Site-Data', '"cache", "storage"');
  return done;
}
