import 'server-only';
import type { Session, User } from '@robrun/db';
import type { Deps } from './deps';
import { hashSessionToken, randomToken } from './security';

const MAX_SESSIONS_PER_USER = 5;
const TOUCH_INTERVAL_MS = 60_000;

export async function createSession(deps: Deps, userId: string, userAgent: string | null): Promise<{ token: string; expiresAt: Date }> {
  const token = randomToken(32); // 256 bits d'entropie
  const now = deps.now();
  const expiresAt = new Date(now.getTime() + deps.config.sessionMaxAgeMs);
  await deps.prisma.session.create({
    data: {
      tokenHash: hashSessionToken(deps.config.sessionSecret, token),
      userId,
      expiresAt,
      lastSeenAt: now,
      userAgent: userAgent?.slice(0, 200) ?? null,
    },
  });
  // Nombre de sessions simultanées borné : les plus anciennes sont révoquées.
  const all = await deps.prisma.session.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { id: true } });
  if (all.length > MAX_SESSIONS_PER_USER) {
    await deps.prisma.session.deleteMany({ where: { id: { in: all.slice(MAX_SESSIONS_PER_USER).map((s) => s.id) } } });
  }
  return { token, expiresAt };
}

/** Retourne la session valide (non expirée, non inactive trop longtemps) ou null. Les sessions périmées sont supprimées. */
export async function findValidSession(deps: Deps, token: string): Promise<(Session & { user: User }) | null> {
  if (!token || token.length > 128) return null;
  const session = await deps.prisma.session.findUnique({
    where: { tokenHash: hashSessionToken(deps.config.sessionSecret, token) },
    include: { user: true },
  });
  if (!session) return null;
  const now = deps.now().getTime();
  if (session.expiresAt.getTime() <= now || now - session.lastSeenAt.getTime() > deps.config.sessionIdleMs) {
    await deps.prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  if (now - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await deps.prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date(now) } }).catch(() => undefined);
  }
  return session;
}

export async function destroySessionByToken(deps: Deps, token: string): Promise<void> {
  await deps.prisma.session.deleteMany({ where: { tokenHash: hashSessionToken(deps.config.sessionSecret, token) } });
}
