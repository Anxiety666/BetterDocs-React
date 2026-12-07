import type { PrismaClient } from '@robrun/db';

/**
 * Session de jeu ACTIVE : toutes les lectures financières (contributions, banque, classement) se limitent à une session. Sans
 * identifiant explicite, la session active fait foi. Une base sans session active est une anomalie (la migration en crée une).
 */
export class NoActiveSessionError extends Error {
  constructor() {
    super('Aucune session de jeu active');
  }
}

type Db = Pick<PrismaClient, 'gameSession'>;

export async function resolveSessionId(db: Db, explicit?: string | null): Promise<string> {
  if (explicit) return explicit;
  const s = await db.gameSession.findFirst({ where: { status: 'ACTIVE' }, select: { id: true } });
  if (!s) throw new NoActiveSessionError();
  return s.id;
}

export interface GameSessionDto {
  id: string;
  number: number;
  name: string;
  serverName: string;
  serverId: string | null;
  status: 'ACTIVE' | 'ARCHIVED';
  startedAt: string;
  endedAt: string | null;
}

interface Row {
  id: string;
  number: number;
  name: string;
  serverName: string;
  serverId: string | null;
  status: 'ACTIVE' | 'ARCHIVED';
  startedAt: Date;
  endedAt: Date | null;
}

export const toSessionDto = (r: Row): GameSessionDto => ({
  id: r.id,
  number: r.number,
  name: r.name,
  serverName: r.serverName,
  serverId: r.serverId,
  status: r.status,
  startedAt: r.startedAt.toISOString(),
  endedAt: r.endedAt?.toISOString() ?? null,
});

export async function getActiveSession(db: Db): Promise<GameSessionDto | null> {
  const s = await db.gameSession.findFirst({ where: { status: 'ACTIVE' } });
  return s ? toSessionDto(s) : null;
}
