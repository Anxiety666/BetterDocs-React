import type { PrismaClient } from '@robrun/db';
import { authorizeWithViewer, buildViewer, type CenterActor, type CenterDeps, type ViewerContext } from './context';

/**
 * Temps réel du DISCORD CONTROL CENTER (phase 13.7.4).
 *
 * Architecture : le bot (seul à tenir la passerelle officielle Discord) écrit des NOTIFICATIONS d'événements dans `DiscordCenterEvent`
 * (type + identifiants de salon et de message, JAMAIS de contenu) ; le site les relit et les diffuse en SSE à chaque administrateur
 * autorisé, qui rechargera le message par l'API REST (droits recalculés). Web et bot ne s'appellent pas : ils passent par la base.
 */

export const CENTER_EVENT_KINDS = ['CREATE', 'UPDATE', 'DELETE', 'BULK_DELETE', 'REACTION', 'MENTION', 'PING', 'RESYNC'] as const;
export type CenterEventKind = (typeof CENTER_EVENT_KINDS)[number];

/** Rétention : événements ordinaires 15 minutes, mentions d'El Zobbot (boîte de réception) 7 jours, signaux de vie 5 minutes. */
export const EVENT_TTL_MS = 15 * 60_000;
export const MENTION_TTL_MS = 7 * 24 * 3_600_000;
export const PING_TTL_MS = 5 * 60_000;
export const PING_EVERY_MS = 30_000;
/** Le temps réel est annoncé « actif » tant que le dernier signal de vie du bot a moins de 90 s. */
export const LIVE_WINDOW_MS = 90_000;

export interface CenterEventRow {
  kind: CenterEventKind;
  channelId: string | null;
  messageId: string | null;
}

const SNOWFLAKE = /^\d{17,20}$/;
const id = (v: unknown): string | null => (typeof v === 'string' && SNOWFLAKE.test(v) ? v : null);

/**
 * Convertit un paquet de la passerelle (`t`, `d`) en notifications. Fonction PURE : ne retient que des identifiants, ignore les autres
 * serveurs et les messages privés (pas de `guild_id`).
 */
export function eventsFromPacket(t: string, d: unknown, opts: { guildId: string; botUserId: string | null }): CenterEventRow[] {
  if (!d || typeof d !== 'object') return [];
  const o = d as Record<string, unknown>;
  if (o.guild_id !== opts.guildId) return [];
  const channelId = id(o.channel_id);
  if (!channelId) return [];
  switch (t) {
    case 'MESSAGE_CREATE': {
      const messageId = id(o.id);
      if (!messageId) return [];
      const rows: CenterEventRow[] = [{ kind: 'CREATE', channelId, messageId }];
      const bot = opts.botUserId;
      const author = (o.author as { id?: unknown } | undefined)?.id;
      if (bot && author !== bot) {
        const mentioned = Array.isArray(o.mentions) && o.mentions.some((m) => (m as { id?: unknown } | null)?.id === bot);
        const repliedToBot = (o.referenced_message as { author?: { id?: unknown } } | null | undefined)?.author?.id === bot;
        if (mentioned || repliedToBot) rows.push({ kind: 'MENTION', channelId, messageId });
      }
      return rows;
    }
    case 'MESSAGE_UPDATE': {
      const messageId = id(o.id);
      return messageId ? [{ kind: 'UPDATE', channelId, messageId }] : [];
    }
    case 'MESSAGE_DELETE': {
      const messageId = id(o.id);
      return messageId ? [{ kind: 'DELETE', channelId, messageId }] : [];
    }
    case 'MESSAGE_DELETE_BULK':
      return [{ kind: 'BULK_DELETE', channelId, messageId: null }];
    case 'MESSAGE_REACTION_ADD':
    case 'MESSAGE_REACTION_REMOVE':
    case 'MESSAGE_REACTION_REMOVE_ALL':
    case 'MESSAGE_REACTION_REMOVE_EMOJI': {
      const messageId = id(o.message_id);
      return messageId ? [{ kind: 'REACTION', channelId, messageId }] : [];
    }
    default:
      return [];
  }
}

type EventDb = Pick<PrismaClient, 'discordCenterEvent'>;

export async function recordCenterEvents(prisma: EventDb, rows: readonly CenterEventRow[]): Promise<void> {
  if (rows.length === 0) return;
  await prisma.discordCenterEvent.createMany({
    data: rows.slice(0, 200).map((r) => ({ kind: r.kind, channelId: r.channelId, messageId: r.messageId })),
  });
}

export async function purgeCenterEvents(prisma: EventDb, now: Date): Promise<number> {
  const t = (ms: number) => new Date(now.getTime() - ms);
  const r = await prisma.discordCenterEvent.deleteMany({
    where: {
      OR: [
        { kind: { in: ['CREATE', 'UPDATE', 'DELETE', 'BULK_DELETE', 'REACTION', 'RESYNC'] }, createdAt: { lt: t(EVENT_TTL_MS) } },
        { kind: 'PING', createdAt: { lt: t(PING_TTL_MS) } },
        { kind: 'MENTION', createdAt: { lt: t(MENTION_TTL_MS) } },
      ],
    },
  });
  return r.count;
}

/** Vrai si le bot a signalé sa passerelle de messages depuis moins de `LIVE_WINDOW_MS`. */
export async function gatewayLive(prisma: EventDb, now: Date): Promise<boolean> {
  const last = await prisma.discordCenterEvent.findFirst({ where: { kind: 'PING' }, orderBy: { id: 'desc' }, select: { createdAt: true } });
  return last !== null && now.getTime() - last.createdAt.getTime() <= LIVE_WINDOW_MS;
}

export interface StreamEvent {
  id: string;
  kind: CenterEventKind;
  channelId: string | null;
  messageId: string | null;
}

export interface Authorizer {
  /** Vrai si l'administrateur peut LIRE ce salon à cet instant (droits du site, de Discord, du bot, salon non exclu). */
  canRead(channelId: string): Promise<boolean>;
}

/**
 * Autorise chaque diffusion : le contexte (rôles Discord en direct, droits du bot, serveur, salons exclus) est reconstruit au plus tous
 * les `ttlMs` (10 s par défaut, comme les permissions sensibles) ; entre deux reconstructions le contrôle de salon est local, sans appel Discord.
 */
export function createStreamAuthorizer(deps: CenterDeps, actor: CenterActor, ttlMs = 10_000): Authorizer {
  let viewer: ViewerContext | null = null;
  let builtAt = 0;
  let building: Promise<ViewerContext | null> | null = null;
  const load = async (): Promise<ViewerContext | null> => {
    const now = deps.now().getTime();
    if (viewer && now - builtAt < ttlMs) return viewer;
    building ??= buildViewer(deps, actor, { fresh: false })
      .then((v) => ('ok' in v ? null : v))
      .catch(() => null)
      .finally(() => {
        building = null;
      });
    const v = await building;
    viewer = v;
    builtAt = deps.now().getTime();
    return v;
  };
  return {
    async canRead(channelId) {
      const v = await load();
      if (!v) return false;
      return authorizeWithViewer(v, actor, channelId, 'read').ok;
    },
  };
}

export interface PollResult {
  events: StreamEvent[];
  /** Dernier identifiant examiné (même s'il n'est pas diffusé) : le curseur avance toujours. */
  cursor: bigint;
  /** Des événements ont pu être manqués : le client doit recharger le salon ouvert. */
  resync: boolean;
}

/** Événements postérieurs à `after`, filtrés par l'autorisation de CHAQUE salon. Les `PING` ne sont jamais diffusés tels quels. */
export async function pollCenterEvents(prisma: EventDb, authz: Authorizer, after: bigint, limit = 200): Promise<PollResult> {
  const [rows, oldest, newest] = await Promise.all([
    prisma.discordCenterEvent.findMany({ where: { id: { gt: after } }, orderBy: { id: 'asc' }, take: limit }),
    after > 0n ? prisma.discordCenterEvent.findFirst({ orderBy: { id: 'asc' }, select: { id: true } }) : Promise.resolve(null),
    after > 0n ? prisma.discordCenterEvent.findFirst({ orderBy: { id: 'desc' }, select: { id: true } }) : Promise.resolve(null),
  ]);
  const gap = after > 0n && ((oldest !== null && oldest.id > after + 1n) || (newest !== null && newest.id < after));
  const out: StreamEvent[] = [];
  let resync = gap;
  let cursor = after;
  for (const r of rows) {
    cursor = r.id;
    if (r.kind === 'PING') continue;
    if (r.kind === 'RESYNC') {
      resync = true;
      continue;
    }
    if (!r.channelId || !(await authz.canRead(r.channelId))) continue;
    out.push({ id: r.id.toString(), kind: r.kind as CenterEventKind, channelId: r.channelId, messageId: r.messageId });
  }
  return { events: out, cursor, resync };
}

/** Identifiant le plus récent (point de départ d'un nouveau flux : on ne rejoue pas l'historique). */
export async function latestCenterEventId(prisma: EventDb): Promise<bigint> {
  const last = await prisma.discordCenterEvent.findFirst({ orderBy: { id: 'desc' }, select: { id: true } });
  return last?.id ?? 0n;
}

export interface InboxItem {
  channelId: string;
  messageId: string;
  at: string;
}

/** Mentions d'El Zobbot des 7 derniers jours (identifiants seulement), limitées aux salons que `authz` autorise à lire. */
export async function mentionInbox(prisma: EventDb, authz: Authorizer, limit = 50): Promise<InboxItem[]> {
  const rows = await prisma.discordCenterEvent.findMany({ where: { kind: 'MENTION' }, orderBy: { id: 'desc' }, take: 300 });
  const out: InboxItem[] = [];
  for (const r of rows) {
    if (out.length >= limit) break;
    if (!r.channelId || !r.messageId) continue;
    if (!(await authz.canRead(r.channelId))) continue;
    out.push({ channelId: r.channelId, messageId: r.messageId, at: r.createdAt.toISOString() });
  }
  return out;
}
