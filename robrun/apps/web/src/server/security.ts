import 'server-only';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { WebConfig } from '@robrun/core';

// ------------------------------------------------------------------ jetons & comparaisons

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function hmac(secret: string, data: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

/** Comparaison à temps constant, indépendante de la longueur des entrées. */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** Empreinte stockée en base : un vol de la base ne permet pas de rejouer un cookie de session. */
export function hashSessionToken(secret: string, token: string): string {
  return hmac(secret, `session:${token}`);
}

/** Jeton CSRF lié à la session (HMAC de l'identifiant de session). */
export function csrfTokenFor(secret: string, sessionId: string): string {
  return hmac(secret, `csrf:${sessionId}`);
}

// ------------------------------------------------------------------ cookies

export function parseCookies(header: string | null | undefined): Record<string, string> {
  // Objet SANS prototype : un cookie nommé `__proto__` ou `constructor` ne peut ni polluer ni masquer un nom légitime.
  const out: Record<string, string> = Object.create(null) as Record<string, string>;
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const name = part.slice(0, i).trim();
    if (!name || Object.hasOwn(out, name)) continue; // le premier cookie gagne
    try {
      out[name] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      /* cookie malformé ignoré */
    }
  }
  return out;
}

export function serializeCookie(name: string, value: string, o: { maxAgeSeconds: number; secure: boolean }): string {
  // HttpOnly : inaccessible au JavaScript. SameSite=Lax : envoyé lors de la redirection top-level de Discord,
  // jamais sur les requêtes inter-sites (POST/fetch). Secure en production.
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(o.maxAgeSeconds))}`,
  ];
  if (o.secure) attrs.push('Secure');
  return attrs.join('; ');
}

export function clearedCookie(name: string, secure: boolean): string {
  return serializeCookie(name, '', { maxAgeSeconds: 0, secure });
}

// ------------------------------------------------------------------ CSRF / origine

/**
 * Contrôle d'origine des requêtes modifiantes : l'en-tête Origin doit être celui du site. À défaut (navigateurs anciens),
 * Sec-Fetch-Site doit valoir same-origin, ou le Referer doit provenir du site. Sinon : refus.
 */
export function isSameOrigin(req: Request, appOrigin: string): boolean {
  const origin = req.headers.get('origin');
  if (origin) return origin === appOrigin;
  if (req.headers.get('sec-fetch-site') === 'same-origin') return true;
  const referer = req.headers.get('referer');
  if (referer) {
    try {
      return new URL(referer).origin === appOrigin;
    } catch {
      return false;
    }
  }
  return false;
}

export function csrfTokenFromRequest(req: Request, formValue?: string | null): string | null {
  return req.headers.get('x-csrf-token') ?? formValue ?? null;
}

// ------------------------------------------------------------------ client

/**
 * Adresse IP du client. X-Forwarded-For n'est lu que si TRUST_PROXY=true (déploiement derrière un reverse proxy
 * de confiance qui AJOUTE l'adresse du client en fin de liste) : on retient alors la dernière entrée.
 */
export const UNKNOWN_IP = 'inconnue';

/**
 * Plafond par IP. Quand l'IP est inconnue (TRUST_PROXY désactivé), tous les clients partagent une même clé : le plafond
 * est alors relevé x10 pour qu'un seul client ne puisse pas épuiser le quota de tous (il ne reste qu'un garde-fou global).
 */
export function ipLimit(ip: string, base: number): number {
  return ip === UNKNOWN_IP ? base * 10 : base;
}

export function clientIp(req: Request, config: Pick<WebConfig, 'trustProxy'>): string {
  if (config.trustProxy) {
    const xff = req.headers.get('x-forwarded-for');
    const last = xff?.split(',').pop()?.trim();
    if (last) return last.slice(0, 64);
  }
  return UNKNOWN_IP;
}
