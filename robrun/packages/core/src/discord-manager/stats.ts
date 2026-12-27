import type { PrismaClient } from '@robrun/db';
import { readBotStatus } from '../bot-status';
import { isSnowflake } from '../discord/snowflake';

/**
 * Statistiques communautaires (13.7.5) : compteurs AGRÉGÉS par jour. Jamais de contenu de message, d'auteur ni de nom : un message =
 * +1 sur le salon ; une session vocale = des minutes. L'activité globale d'un salon est un nombre, pas une conversation.
 */
export const STAT_METRICS = [
  'join',
  'leave',
  'members',
  'messages',
  'voice_minutes',
  'tickets_opened',
  'tickets_closed',
  'applications',
] as const;
export type StatMetric = (typeof STAT_METRICS)[number];
export const STATS_RETENTION = { min: 7, max: 730, default: 90 } as const;
export const PERIODS = [7, 30, 90, 365] as const;

type Db = Pick<PrismaClient, '$executeRaw' | 'communityStatDaily'>;

/** Jour du clan (Europe/Paris) au format AAAA-MM-JJ. */
export function clanDay(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Incrément atomique : une seule requête, sans lecture préalable (aucune perte entre deux processus). */
export async function bump(db: Db, metric: StatMetric, scopeId: string, now: Date, amount = 1): Promise<void> {
  if (scopeId !== 'guild' && !isSnowflake(scopeId)) return;
  if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 100_000) return;
  const day = clanDay(now);
  await db.$executeRaw`INSERT INTO "CommunityStatDaily" ("day","metric","scopeId","value") VALUES (${day}::date, ${metric}, ${scopeId}, ${amount})
    ON CONFLICT ("day","metric","scopeId") DO UPDATE SET "value" = "CommunityStatDaily"."value" + ${amount}`;
}

/** Valeur absolue du jour (ex. nombre de membres) : la dernière mesure l'emporte. */
export async function setDaily(db: Db, metric: StatMetric, scopeId: string, now: Date, value: number): Promise<void> {
  if (!Number.isInteger(value) || value < 0 || value > 10_000_000) return;
  const day = clanDay(now);
  await db.$executeRaw`INSERT INTO "CommunityStatDaily" ("day","metric","scopeId","value") VALUES (${day}::date, ${metric}, ${scopeId}, ${value})
    ON CONFLICT ("day","metric","scopeId") DO UPDATE SET "value" = ${value}`;
}

export interface StatPoint {
  day: string;
  value: number;
}

const addDays = (d: string, n: number) => {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

/** Série complète (jours manquants = 0) sur `days` jours se terminant aujourd'hui. */
function fill(rows: { day: Date; value: number }[], from: string, days: number, carry = false): StatPoint[] {
  const by = new Map(rows.map((r) => [r.day.toISOString().slice(0, 10), r.value]));
  const out: StatPoint[] = [];
  let last = 0;
  for (let i = 0; i < days; i++) {
    const d = addDays(from, i);
    const v = by.get(d);
    if (v !== undefined) last = v;
    out.push({ day: d, value: v ?? (carry ? last : 0) });
  }
  return out;
}

export interface CommunityDashboard {
  days: number;
  from: string;
  to: string;
  retentionDays: number;
  growth: StatPoint[];
  joins: StatPoint[];
  leaves: StatPoint[];
  tickets: { opened: StatPoint[]; closed: StatPoint[] };
  voiceMinutes: StatPoint[];
  channelActivity: { channelId: string; name: string; messages: number }[];
  voiceByChannel: { channelId: string; name: string; minutes: number }[];
  applications: { new: number; hold: number; accepted: number; refused: number };
  tickets_now: { open: number; closed: number };
  roles: { id: string; name: string; members: number }[];
  bot: { state: string; reason: string; gatewayConnected: boolean | null; lastSeenSecondsAgo: number | null };
  coverage: { firstDay: string | null };
}

export async function communityDashboard(
  prisma: PrismaClient,
  p: { days: number; now: Date; channelNames: ReadonlyMap<string, string> },
): Promise<CommunityDashboard> {
  const days = (PERIODS as readonly number[]).includes(p.days) ? p.days : 30;
  const to = clanDay(p.now);
  const from = addDays(to, -(days - 1));
  const settings = await prisma.managerSettings.findUnique({ where: { id: 'manager' } });
  const retentionDays = settings?.statsRetentionDays ?? STATS_RETENTION.default;
  const rows = await prisma.communityStatDaily.findMany({
    where: { day: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } },
  });
  const series = (metric: StatMetric, carry = false) =>
    fill(
      rows.filter((r) => r.metric === metric && r.scopeId === 'guild').map((r) => ({ day: r.day, value: r.value })),
      from,
      days,
      carry,
    );
  const sumBy = (metric: StatMetric) => {
    const m = new Map<string, number>();
    for (const r of rows) if (r.metric === metric && r.scopeId !== 'guild') m.set(r.scopeId, (m.get(r.scopeId) ?? 0) + r.value);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
  };
  const [apps, ticketCounts, users, dbRoles, first, status] = await Promise.all([
    prisma.application.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.ticket.groupBy({ by: ['status'], where: { category: { confidential: false } }, _count: { _all: true } }),
    prisma.user.findMany({ where: { inGuild: true }, select: { roleIds: true }, take: 20_000 }),
    prisma.discordRole.findMany({ select: { id: true, name: true } }),
    prisma.communityStatDaily.findFirst({ orderBy: { day: 'asc' }, select: { day: true } }),
    readBotStatus(prisma),
  ]);
  const cnt = (rowsG: { status: string; _count: { _all: number } }[], s: string) => rowsG.find((r) => r.status === s)?._count._all ?? 0;
  const roleCount = new Map<string, number>();
  for (const u of users) for (const r of u.roleIds) roleCount.set(r, (roleCount.get(r) ?? 0) + 1);
  const name = (id: string) => p.channelNames.get(id) ?? 'Salon supprimé';
  return {
    days,
    from,
    to,
    retentionDays,
    growth: series('members', true),
    joins: series('join'),
    leaves: series('leave'),
    tickets: { opened: series('tickets_opened'), closed: series('tickets_closed') },
    voiceMinutes: series('voice_minutes'),
    channelActivity: sumBy('messages').map(([id, messages]) => ({ channelId: id, name: name(id), messages })),
    voiceByChannel: sumBy('voice_minutes').map(([id, minutes]) => ({ channelId: id, name: name(id), minutes })),
    applications: { new: cnt(apps, 'NEW'), hold: cnt(apps, 'HOLD'), accepted: cnt(apps, 'ACCEPTED'), refused: cnt(apps, 'REFUSED') },
    tickets_now: {
      open: ticketCounts.filter((t) => t.status !== 'CLOSED').reduce((s, t) => s + t._count._all, 0),
      closed: cnt(ticketCounts, 'CLOSED'),
    },
    roles: dbRoles
      .map((r) => ({ id: r.id, name: r.name, members: roleCount.get(r.id) ?? 0 }))
      .filter((r) => r.members > 0)
      .sort((a, b) => b.members - a.members)
      .slice(0, 20),
    bot: {
      state: status.state,
      reason: status.reason,
      gatewayConnected: status.state === 'connected',
      lastSeenSecondsAgo: status.heartbeatAgeSeconds,
    },
    coverage: { firstDay: first ? first.day.toISOString().slice(0, 10) : null },
  };
}

/** Rétention : supprime les compteurs plus anciens que la durée choisie (7 à 730 jours). Exécuté par le site (le bot n'a pas le droit de suppression). */
export async function purgeOldStats(prisma: PrismaClient, now: Date): Promise<number> {
  const s = await prisma.managerSettings.findUnique({ where: { id: 'manager' } });
  const keep = Math.min(Math.max(s?.statsRetentionDays ?? STATS_RETENTION.default, STATS_RETENTION.min), STATS_RETENTION.max);
  const limit = new Date(`${addDays(clanDay(now), -keep)}T00:00:00Z`);
  const r = await prisma.communityStatDaily.deleteMany({ where: { day: { lt: limit } } });
  return r.count;
}
