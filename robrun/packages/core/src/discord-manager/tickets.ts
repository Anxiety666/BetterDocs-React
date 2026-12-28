import type { PrismaClient } from '@robrun/db';
import { z } from 'zod';
import { writeAudit } from '../audit';
import { failure, type CenterActor, type CenterDeps, type CenterFailure } from '../discord-center/context';
import { isSnowflake } from '../discord/snowflake';
import { bitOf } from './bits';
import { bump } from './stats';

/** EL ZOBIUM TICKET CENTER (13.7.5) : métadonnées en base ; les échanges restent dans un salon Discord privé, jamais copiés. */
export const TICKET_KINDS = ['SUPPORT', 'RECRUITMENT', 'REPORT', 'ADMIN', 'FINANCE', 'CUSTOM'] as const;
export const TICKET_STATUSES = ['OPEN', 'IN_PROGRESS', 'WAITING', 'CLOSED'] as const;
export const TICKET_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export const MAX_OPEN_PER_MEMBER = 3;
export const OPEN_COOLDOWN_SECONDS = 30;
export const TICKET_BUTTON = 'tkt';

export const questionSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9_-]{2,24}$/),
    label: z.string().trim().min(2).max(45),
    required: z.boolean().default(true),
    maxLength: z.number().int().min(10).max(1000).default(400),
  })
  .strict();
export type TicketQuestion = z.infer<typeof questionSchema>;

export const ticketCategoryInputSchema = z
  .object({
    key: z.string().regex(/^[a-z0-9_-]{2,24}$/),
    label: z.string().trim().min(2).max(60),
    description: z.string().max(200).default(''),
    kind: z.enum(TICKET_KINDS),
    handlerRoleIds: z.array(z.string()).min(1).max(8),
    parentChannelId: z.string().nullable(),
    questions: z.array(questionSchema).max(5),
    firstResponseMin: z.number().int().min(5).max(10080),
    resolveMin: z.number().int().min(15).max(43200),
    confidential: z.boolean(),
    enabled: z.boolean(),
    position: z.number().int().min(0).max(99).default(0),
  })
  .strict();
export type TicketCategoryInput = z.infer<typeof ticketCategoryInputSchema>;

/** Une catégorie « confidentielle » n'est visible que des détenteurs d'un de ses rôles gestionnaires (ou d'un administrateur principal). */
export function canSeeCategory(
  cat: { handlerRoleIds: string[]; confidential: boolean },
  viewer: { roleIds: readonly string[]; isOwner: boolean },
): boolean {
  if (viewer.isOwner) return true;
  const handler = cat.handlerRoleIds.some((r) => viewer.roleIds.includes(r));
  return cat.confidential ? handler : true;
}

export function ticketDeadlines(createdAt: Date, cat: { firstResponseMin: number; resolveMin: number }) {
  return {
    firstResponseDue: new Date(createdAt.getTime() + cat.firstResponseMin * 60_000),
    resolveDue: new Date(createdAt.getTime() + cat.resolveMin * 60_000),
  };
}

export interface TicketViewer {
  userId: string;
  discordId: string;
  username: string;
  roleIds: string[];
  isOwner: boolean;
  ip?: string | null;
}

const asActor = (v: TicketViewer): CenterActor => ({ userId: v.userId, discordId: v.discordId, username: v.username, ip: v.ip ?? null });

// ---------------------------------------------------------------------------------------------------------------- catégories

export async function listTicketCategories(deps: CenterDeps, viewer: TicketViewer, opts: { includeDisabled?: boolean } = {}) {
  const rows = await deps.prisma.ticketCategory.findMany({
    where: opts.includeDisabled ? {} : { enabled: true },
    orderBy: [{ position: 'asc' }, { label: 'asc' }],
  });
  return rows
    .filter((c) => canSeeCategory(c, viewer))
    .map((c) => ({
      id: c.id,
      key: c.key,
      label: c.label,
      description: c.description,
      kind: c.kind,
      handlerRoleIds: c.handlerRoleIds,
      parentChannelId: c.parentChannelId,
      questions: questionSchema.array().safeParse(c.questions).data ?? [],
      firstResponseMin: c.firstResponseMin,
      resolveMin: c.resolveMin,
      confidential: c.confidential,
      enabled: c.enabled,
      position: c.position,
    }));
}

/** Création / modification d'une catégorie : rôles gestionnaires existants et jamais @everyone, catégorie Discord existante. */
export async function saveTicketCategory(
  deps: CenterDeps,
  viewer: TicketViewer,
  input: TicketCategoryInput,
): Promise<{ ok: true; id: string } | CenterFailure> {
  const [roles, channels] = await Promise.all([deps.discord.getGuildRoles(deps.guildId), deps.discord.listManagedChannels(deps.guildId)]);
  for (const id of input.handlerRoleIds)
    if (!isSnowflake(id) || id === deps.guildId || !roles.some((r) => r.id === id))
      return failure(422, 'role_invalide', 'Un rôle gestionnaire n’existe pas (ou est @everyone).');
  const [welcome, recruit] = await Promise.all([
    deps.prisma.welcomeConfig.findUnique({ where: { id: 'welcome' }, select: { selfRoleIds: true, rulesRoleId: true } }),
    deps.prisma.recruitmentConfig.findUnique({ where: { id: 'recruitment' }, select: { acceptRoleId: true } }),
  ]);
  const autoGiven = new Set([...(welcome?.selfRoleIds ?? []), welcome?.rulesRoleId, recruit?.acceptRoleId].filter((x): x is string => !!x));
  if (input.handlerRoleIds.some((id) => autoGiven.has(id)))
    return failure(
      422,
      'role_interdit',
      'Un rôle attribué automatiquement (libre-service, règlement, acceptation) ne peut pas gérer des tickets.',
    );
  if (input.parentChannelId !== null && !channels.some((c) => c.id === input.parentChannelId && c.type === 4))
    return failure(422, 'categorie_invalide', 'La catégorie Discord des tickets n’existe pas.');
  const existing = await deps.prisma.ticketCategory.findUnique({ where: { key: input.key } });
  if (existing && !canSeeCategory(existing, viewer)) return failure(404, 'categorie_introuvable', 'Catégorie introuvable.');
  const data = { ...input, questions: input.questions };
  const row = await deps.prisma.$transaction(async (tx) => {
    const saved = await tx.ticketCategory.upsert({ where: { key: input.key }, update: data, create: data });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'server_manager.ticket.category_save',
      actorDiscordId: viewer.discordId,
      actorName: viewer.username,
      ip: viewer.ip ?? null,
      targetType: 'ticket_category',
      targetId: saved.id,
    });
    return saved;
  });
  return { ok: true, id: row.id };
}

// ---------------------------------------------------------------------------------------------------------------- ouverture

const OPENER_ALLOW =
  bitOf('VIEW_CHANNEL') | bitOf('SEND_MESSAGES') | bitOf('READ_MESSAGE_HISTORY') | bitOf('ATTACH_FILES') | bitOf('EMBED_LINKS');
const HANDLER_ALLOW = OPENER_ALLOW | bitOf('MANAGE_MESSAGES');
const VIEW = bitOf('VIEW_CHANNEL');

const clean = (s: string) => s.replace(/[\p{Cc}\p{Cf}]/gu, (c) => (c === '\n' ? '\n' : '')).trim();

export type OpenResult = { ok: true; ticketId: string; number: number; channelId: string } | CenterFailure;

/**
 * Ouvre un ticket pour un membre (depuis Discord) : limites par membre, formulaire validé, salon PRIVÉ (visible du demandeur et des rôles
 * gestionnaires seulement), ligne en base. En cas d'échec en base, le salon créé est supprimé.
 */
export async function openTicket(
  deps: CenterDeps,
  opener: { discordId: string; username: string },
  p: { categoryKey: string; subject: string; answers: Record<string, string> },
): Promise<OpenResult> {
  if (!isSnowflake(opener.discordId)) return failure(422, 'membre_invalide', 'Identifiant invalide.');
  const cat = await deps.prisma.ticketCategory.findUnique({ where: { key: p.categoryKey } });
  if (!cat?.enabled) return failure(404, 'categorie_introuvable', 'Cette catégorie de ticket n’existe pas ou est fermée.');
  const questions = questionSchema.array().safeParse(cat.questions).data ?? [];
  const answers: { id: string; answer: string }[] = [];
  for (const q of questions) {
    const a = clean(p.answers[q.id] ?? '').slice(0, q.maxLength);
    if (q.required && a.length === 0) return failure(422, 'reponse_requise', `Réponse obligatoire : ${q.label}`);
    answers.push({ id: q.id, answer: a });
  }
  const subject = clean(p.subject).slice(0, 100) || cat.label;
  const now = deps.now();
  const open = await deps.prisma.ticket.findMany({
    where: { openerDiscordId: opener.discordId, status: { not: 'CLOSED' } },
    select: { createdAt: true },
  });
  if (open.length >= MAX_OPEN_PER_MEMBER)
    return failure(
      429,
      'trop_de_tickets',
      `Vous avez déjà ${MAX_OPEN_PER_MEMBER} tickets ouverts : fermez-en un avant d’en ouvrir un autre.`,
    );
  const last = open.reduce<Date | null>((m, t) => (m === null || t.createdAt > m ? t.createdAt : m), null);
  if (last && now.getTime() - last.getTime() < OPEN_COOLDOWN_SECONDS * 1000)
    return failure(429, 'trop_rapide', 'Patientez quelques secondes avant d’ouvrir un autre ticket.');
  const roles = await deps.discord.getGuildRoles(deps.guildId);
  const handlers = cat.handlerRoleIds.filter((id) => id !== deps.guildId && roles.some((r) => r.id === id));
  if (handlers.length === 0)
    return failure(409, 'aucun_gestionnaire', 'Cette catégorie n’a plus de rôle gestionnaire valide : prévenez un responsable.');
  let channelId: string;
  try {
    const created = await deps.discord.createChannel(
      deps.guildId,
      {
        name: `ticket-${cat.key}-${Math.floor(now.getTime() / 1000).toString(36)}`.slice(0, 100),
        type: 0,
        parent_id: cat.parentChannelId,
        topic: `Ticket privé · ${cat.label}`,
        permission_overwrites: [
          { id: deps.guildId, type: 0, allow: '0', deny: String(VIEW) },
          { id: opener.discordId, type: 1, allow: String(OPENER_ALLOW), deny: '0' },
          ...handlers.map((id) => ({ id, type: 0 as const, allow: String(HANDLER_ALLOW), deny: '0' })),
        ],
      },
      'EL ZOBIUM · ouverture de ticket',
    );
    channelId = created.id;
  } catch (e) {
    const code = (e as { code?: unknown }).code;
    return failure(
      502,
      'discord_refuse',
      `Discord a refusé de créer le salon du ticket${typeof code === 'number' ? ` (code ${code})` : ''}.`,
    );
  }
  class LimitHit extends Error {
    constructor(readonly code: 'trop_de_tickets' | 'trop_rapide') {
      super(code);
    }
  }
  try {
    const row = await deps.prisma.$transaction(async (tx) => {
      // Limites relues SOUS verrou par demandeur (même clé que le déclencheur de la base) : deux ouvertures simultanées ne dépassent rien.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`ticket-open:${opener.discordId}`}, 0))`;
      const now2 = await tx.ticket.findMany({
        where: { openerDiscordId: opener.discordId, status: { not: 'CLOSED' } },
        select: { createdAt: true },
      });
      if (now2.length >= MAX_OPEN_PER_MEMBER) throw new LimitHit('trop_de_tickets');
      const last2 = now2.reduce<Date | null>((m, x) => (m === null || x.createdAt > m ? x.createdAt : m), null);
      if (last2 && deps.now().getTime() - last2.getTime() < OPEN_COOLDOWN_SECONDS * 1000) throw new LimitHit('trop_rapide');
      const t = await tx.ticket.create({
        data: { categoryId: cat.id, openerDiscordId: opener.discordId, subject, answers, channelId },
      });
      await tx.ticketEvent.create({ data: { ticketId: t.id, kind: 'OPENED', actorDiscordId: opener.discordId } });
      return t;
    });
    if (!cat.confidential) await bump(deps.prisma, 'tickets_opened', 'guild', now).catch(() => undefined);
    return { ok: true, ticketId: row.id, number: row.number, channelId };
  } catch (e) {
    await deps.discord.deleteChannel(channelId, 'EL ZOBIUM · échec d’enregistrement du ticket').catch(() => undefined);
    if (e instanceof LimitHit || (e instanceof Error && e.message.includes('ticket_limit')))
      return e instanceof LimitHit && e.code === 'trop_rapide'
        ? failure(429, 'trop_rapide', 'Patientez quelques secondes avant d’ouvrir un autre ticket.')
        : failure(
            429,
            'trop_de_tickets',
            `Vous avez déjà ${MAX_OPEN_PER_MEMBER} tickets ouverts : fermez-en un avant d’en ouvrir un autre.`,
          );
    return failure(500, 'enregistrement_impossible', 'Le ticket n’a pas pu être enregistré.');
  }
}

/** Message d'accueil du salon du ticket (aucune donnée du formulaire n'est répétée dans un salon public : le salon est privé). */
export function ticketIntroBody(t: { number: number; subject: string }, cat: { label: string; description: string }) {
  return {
    embeds: [
      {
        title: `Ticket n° ${t.number} · ${cat.label}`.slice(0, 256),
        description:
          `${t.subject}\n\nUn responsable va répondre. Décrivez votre demande dans ce salon, il n’est visible que de vous et de l’équipe concernée.`.slice(
            0,
            2000,
          ),
        color: 0x3fa7a0,
        footer: { text: `Ticket n° ${t.number}` },
      },
    ],
    allowed_mentions: { parse: [] as 'everyone'[], roles: [] as string[], users: [] as string[] },
    components: [
      {
        type: 1,
        components: [
          { type: 2, style: 4, label: 'Fermer le ticket', custom_id: `${TICKET_BUTTON}:close:${t.number}` },
          { type: 2, style: 2, label: 'Prendre en charge', custom_id: `${TICKET_BUTTON}:claim:${t.number}` },
        ],
      },
    ],
  };
}

// ---------------------------------------------------------------------------------------------------------------- traitement

export interface TicketRow {
  id: string;
  number: number;
  category: { key: string; label: string; kind: string; confidential: boolean };
  subject: string;
  status: string;
  priority: string;
  assigneeUserId: string | null;
  channelId: string | null;
  createdAt: string;
  firstResponseAt: string | null;
  closedAt: string | null;
  firstResponseOverdue: boolean;
  resolveOverdue: boolean;
  version: number;
}

type DbTicket = NonNullable<Awaited<ReturnType<typeof loadTicket>>>;

async function loadTicket(deps: CenterDeps, id: string) {
  if (!/^[a-z0-9]{20,32}$/.test(id)) return null;
  return deps.prisma.ticket.findUnique({ where: { id }, include: { category: true } });
}

function toRow(t: DbTicket, now: Date): TicketRow {
  const due = ticketDeadlines(t.createdAt, t.category);
  return {
    id: t.id,
    number: t.number,
    category: { key: t.category.key, label: t.category.label, kind: t.category.kind, confidential: t.category.confidential },
    subject: t.subject,
    status: t.status,
    priority: t.priority,
    assigneeUserId: t.assigneeUserId,
    channelId: t.channelId,
    createdAt: t.createdAt.toISOString(),
    firstResponseAt: t.firstResponseAt?.toISOString() ?? null,
    closedAt: t.closedAt?.toISOString() ?? null,
    firstResponseOverdue: t.status !== 'CLOSED' && t.firstResponseAt === null && now > due.firstResponseDue,
    resolveOverdue: t.status !== 'CLOSED' && now > due.resolveDue,
    version: t.version,
  };
}

export async function listTickets(
  deps: CenterDeps,
  viewer: TicketViewer,
  f: { status?: string; priority?: string; categoryKey?: string; mine?: boolean } = {},
): Promise<{ ok: true; tickets: TicketRow[] }> {
  const rows = await deps.prisma.ticket.findMany({
    where: {
      ...(f.status && (TICKET_STATUSES as readonly string[]).includes(f.status) ? { status: f.status } : {}),
      ...(f.priority && (TICKET_PRIORITIES as readonly string[]).includes(f.priority) ? { priority: f.priority } : {}),
      ...(f.categoryKey ? { category: { key: f.categoryKey } } : {}),
      ...(f.mine ? { assigneeUserId: viewer.userId } : {}),
    },
    include: { category: true },
    orderBy: [{ createdAt: 'desc' }],
    take: 300,
  });
  const now = deps.now();
  return { ok: true, tickets: rows.filter((t) => canSeeCategory(t.category, viewer)).map((t) => toRow(t, now)) };
}

export async function getTicket(deps: CenterDeps, viewer: TicketViewer, id: string) {
  const t = await loadTicket(deps, id);
  if (!t || !canSeeCategory(t.category, viewer)) return failure(404, 'ticket_introuvable', 'Ticket introuvable.');
  const events = await deps.prisma.ticketEvent.findMany({ where: { ticketId: t.id }, orderBy: { createdAt: 'asc' }, take: 200 });
  return {
    ok: true as const,
    ticket: toRow(t, deps.now()),
    answers: t.answers,
    openerDiscordId: t.openerDiscordId,
    closeReason: t.closeReason,
    reopenedCount: t.reopenedCount,
    events: events.map((e) => ({ kind: e.kind, at: e.createdAt.toISOString(), detail: e.detail })),
  };
}

export type TicketChange =
  | { kind: 'assign'; assigneeUserId: string | null }
  | { kind: 'status'; status: 'OPEN' | 'IN_PROGRESS' | 'WAITING' }
  | { kind: 'priority'; priority: (typeof TICKET_PRIORITIES)[number] }
  | { kind: 'close'; reason: string }
  | { kind: 'reopen' };

/** Modification d'un ticket : visibilité de la catégorie, version attendue (409 si périmée), historique en ajout seul, droits du salon ajustés à la fermeture. */
export async function changeTicket(
  deps: CenterDeps,
  viewer: TicketViewer,
  id: string,
  expectedVersion: number,
  change: TicketChange,
): Promise<{ ok: true; ticket: TicketRow } | CenterFailure> {
  const t = await loadTicket(deps, id);
  if (!t || !canSeeCategory(t.category, viewer)) return failure(404, 'ticket_introuvable', 'Ticket introuvable.');
  if (t.version !== expectedVersion) return failure(409, 'perime', 'Ce ticket a été modifié entre-temps : rechargez-le.');
  if (t.status === 'CLOSED' && change.kind !== 'reopen') return failure(409, 'ticket_ferme', 'Ce ticket est fermé : rouvrez-le d’abord.');
  if (t.status !== 'CLOSED' && change.kind === 'reopen') return failure(409, 'ticket_ouvert', 'Ce ticket est déjà ouvert.');
  const now = deps.now();
  const data: Parameters<CenterDeps['prisma']['ticket']['update']>[0]['data'] = { version: { increment: 1 } };
  let event: { kind: string; detail: string | null } = { kind: change.kind.toUpperCase(), detail: null };
  if (change.kind === 'assign') {
    if (change.assigneeUserId !== null) {
      const u = await deps.prisma.user.findUnique({ where: { id: change.assigneeUserId }, select: { roleIds: true, inGuild: true } });
      if (!u?.inGuild || !t.category.handlerRoleIds.some((r) => u.roleIds.includes(r)))
        return failure(422, 'assigne_invalide', 'La personne assignée doit détenir un rôle gestionnaire de cette catégorie.');
    }
    data.assigneeUserId = change.assigneeUserId;
    if (change.assigneeUserId !== null && t.status === 'OPEN') data.status = 'IN_PROGRESS';
    if (change.assigneeUserId !== null && t.firstResponseAt === null) data.firstResponseAt = now;
    event = { kind: change.assigneeUserId ? 'ASSIGNED' : 'UNASSIGNED', detail: null };
  } else if (change.kind === 'status') {
    data.status = change.status;
    if (change.status === 'IN_PROGRESS' && t.firstResponseAt === null) data.firstResponseAt = now;
    event = { kind: 'STATUS', detail: `${t.status} → ${change.status}` };
  } else if (change.kind === 'priority') {
    data.priority = change.priority;
    event = { kind: 'PRIORITY', detail: `${t.priority} → ${change.priority}` };
  } else if (change.kind === 'close') {
    const reason = clean(change.reason).slice(0, 200);
    if (reason.length < 3) return failure(422, 'motif_requis', 'Indiquez le motif de fermeture (3 caractères minimum).');
    data.status = 'CLOSED';
    data.closedAt = now;
    data.closeReason = reason;
    event = { kind: 'CLOSED', detail: null };
  } else {
    data.status = 'OPEN';
    data.closedAt = null;
    data.closeReason = null;
    data.reopenedCount = { increment: 1 };
    event = { kind: 'REOPENED', detail: null };
  }
  const updated = await deps.prisma.$transaction(async (tx) => {
    const r = await tx.ticket.updateMany({ where: { id: t.id, version: expectedVersion }, data });
    if (r.count !== 1) return null;
    await tx.ticketEvent.create({ data: { ticketId: t.id, kind: event.kind, actorUserId: viewer.userId, detail: event.detail } });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: `server_manager.ticket.${change.kind}`,
      actorDiscordId: viewer.discordId,
      actorName: viewer.username,
      ip: viewer.ip ?? null,
      targetType: 'ticket',
      targetId: t.id,
    });
    return tx.ticket.findUniqueOrThrow({ where: { id: t.id }, include: { category: true } });
  });
  if (!updated) return failure(409, 'perime', 'Ce ticket a été modifié entre-temps : rechargez-le.');
  if (change.kind === 'close' && !t.category.confidential) await bump(deps.prisma, 'tickets_closed', 'guild', now).catch(() => undefined);
  // Salon : à la fermeture le demandeur ne peut plus écrire ; à la réouverture il le peut de nouveau. Un échec Discord n'annule pas le statut.
  if (t.channelId && (change.kind === 'close' || change.kind === 'reopen')) {
    try {
      await deps.discord.setChannelOverwrite(
        t.channelId,
        t.openerDiscordId,
        {
          type: 1,
          allow: String(change.kind === 'close' ? VIEW | bitOf('READ_MESSAGE_HISTORY') : OPENER_ALLOW),
          deny: String(change.kind === 'close' ? bitOf('SEND_MESSAGES') : 0n),
        },
        asActorReason(viewer, change.kind),
      );
    } catch {
      await deps.prisma.ticketEvent.create({ data: { ticketId: t.id, kind: 'DISCORD_SYNC_FAILED', actorUserId: viewer.userId } });
    }
  }
  return { ok: true, ticket: toRow(updated, now) };
}

const asActorReason = (v: TicketViewer, what: string) => `EL ZOBIUM · ${asActor(v).username.slice(0, 32)} · ticket ${what}`.slice(0, 200);

/** Fermeture ou prise en charge depuis Discord (boutons du salon) : le membre doit détenir un rôle gestionnaire, ou être le demandeur pour fermer. */
export async function actFromChannel(
  deps: CenterDeps,
  clicker: { discordId: string; roleIds: string[] },
  number: number,
  action: 'close' | 'claim',
): Promise<{ ok: true; message: string } | CenterFailure> {
  const t = await deps.prisma.ticket.findUnique({ where: { number }, include: { category: true } });
  if (!t) return failure(404, 'ticket_introuvable', 'Ticket introuvable.');
  const isHandler = t.category.handlerRoleIds.some((r) => clicker.roleIds.includes(r));
  const isOpener = t.openerDiscordId === clicker.discordId;
  if (!isHandler && !(action === 'close' && isOpener)) return failure(403, 'non_autorise', 'Vous ne pouvez pas faire cela sur ce ticket.');
  if (t.status === 'CLOSED') return failure(409, 'ticket_ferme', 'Ce ticket est déjà fermé.');
  const now = deps.now();
  await deps.prisma.$transaction(async (tx) => {
    if (action === 'close')
      await tx.ticket.update({
        where: { id: t.id },
        data: {
          status: 'CLOSED',
          closedAt: now,
          closeReason: isOpener ? 'Fermé par le demandeur' : 'Fermé depuis Discord',
          version: { increment: 1 },
        },
      });
    else
      await tx.ticket.update({
        where: { id: t.id },
        data: { status: 'IN_PROGRESS', firstResponseAt: t.firstResponseAt ?? now, version: { increment: 1 } },
      });
    await tx.ticketEvent.create({
      data: { ticketId: t.id, kind: action === 'close' ? 'CLOSED' : 'CLAIMED', actorDiscordId: clicker.discordId },
    });
  });
  if (action === 'close' && !t.category.confidential) await bump(deps.prisma, 'tickets_closed', 'guild', now).catch(() => undefined);
  if (action === 'close' && t.channelId)
    await deps.discord
      .setChannelOverwrite(
        t.channelId,
        t.openerDiscordId,
        { type: 1, allow: String(VIEW | bitOf('READ_MESSAGE_HISTORY')), deny: String(bitOf('SEND_MESSAGES')) },
        'EL ZOBIUM · fermeture de ticket',
      )
      .catch(() => undefined);
  return { ok: true, message: action === 'close' ? 'Ticket fermé.' : 'Ticket pris en charge.' };
}

/** Indicateurs du centre de tickets (seulement les catégories visibles du demandeur). */
export async function ticketStats(deps: CenterDeps, viewer: TicketViewer) {
  const list = await listTickets(deps, viewer, {});
  const by = (pred: (t: TicketRow) => boolean) => list.tickets.filter(pred).length;
  const resolved = list.tickets.filter((t) => t.closedAt);
  const avg =
    resolved.length === 0
      ? null
      : Math.round(resolved.reduce((s, t) => s + (Date.parse(t.closedAt!) - Date.parse(t.createdAt)), 0) / resolved.length / 60_000);
  return {
    ok: true as const,
    open: by((t) => t.status !== 'CLOSED'),
    closed: by((t) => t.status === 'CLOSED'),
    urgent: by((t) => t.status !== 'CLOSED' && t.priority === 'URGENT'),
    overdue: by((t) => t.firstResponseOverdue || t.resolveOverdue),
    averageResolutionMinutes: avg,
  };
}

/**
 * Identifiants des salons de tickets de catégories CONFIDENTIELLES (13.7.6) : à exclure des statistiques par salon et de
 * l'historique des modifications, qui ne doivent révéler ni leur existence ni leur nom technique.
 */
export async function confidentialTicketChannelIds(prisma: PrismaClient): Promise<Set<string>> {
  const rows = await prisma.ticket.findMany({
    where: { channelId: { not: null }, category: { confidential: true } },
    select: { channelId: true },
  });
  return new Set(rows.flatMap((r) => (r.channelId ? [r.channelId] : [])));
}
