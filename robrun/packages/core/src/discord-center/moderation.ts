import { z } from 'zod';
import { writeAudit } from '../audit';
import { PERM } from '../announcements/discord-permissions';
import type { AuditLogEntry } from '../discord/client';
import { isSnowflake } from '../discord/snowflake';
import { topRolePosition } from '../permissions/hierarchy';
import { cleanMessageText } from './compose';
import {
  buildViewer,
  discordFailure,
  failure,
  failureCode,
  resolveTarget,
  visibleChannels,
  type CenterActor,
  type CenterDeps,
  type CenterFailure,
  type ViewerContext,
} from './context';
import { DP, has } from './perms';

type Result<T> = ({ ok: true } & T) | CenterFailure;

export const SANCTION_ACTIONS = ['WARN', 'TIMEOUT', 'UNTIMEOUT', 'KICK', 'BAN', 'UNBAN', 'DELETE_MESSAGE'] as const;
export type SanctionAction = (typeof SANCTION_ACTIONS)[number];

/** Permission APPLICATIVE exigée par action (jamais accordée automatiquement). */
export const SANCTION_PERMISSION: Record<SanctionAction, string> = {
  WARN: 'discord.moderation.warn',
  TIMEOUT: 'discord.moderation.timeout',
  UNTIMEOUT: 'discord.moderation.timeout',
  KICK: 'discord.moderation.kick',
  BAN: 'discord.moderation.ban',
  UNBAN: 'discord.moderation.ban',
  DELETE_MESSAGE: 'discord.moderation.delete_message',
};

/** Droit DISCORD exigé de l'administrateur ET du bot (niveau serveur) ; `null` : droit de salon (suppression) ou aucun (avertissement). */
const GUILD_BIT: Record<SanctionAction, bigint | null> = {
  WARN: null,
  TIMEOUT: DP.MODERATE_MEMBERS,
  UNTIMEOUT: DP.MODERATE_MEMBERS,
  KICK: DP.KICK_MEMBERS,
  BAN: DP.BAN_MEMBERS,
  UNBAN: DP.BAN_MEMBERS,
  DELETE_MESSAGE: null,
};

export const CONFIRM_PHRASE: Partial<Record<SanctionAction, string>> = { KICK: 'CONFIRMER EXPULSION', BAN: 'CONFIRMER BANNISSEMENT' };
export const TIMEOUT_MAX_MINUTES = 28 * 24 * 60;
export const MODERATION_LIMITS = { perActorPer10Min: 10, bansPer10Min: 3, reasonMin: 5, reasonMax: 300 } as const;

const actorAudit = (a: CenterActor) => ({ actorDiscordId: a.discordId, actorName: a.username, ip: a.ip ?? null });

const ALL = (1n << 64n) - 1n;
/** Droits « de serveur » d'un membre : @everyone + ses rôles ; Administrateur = tout. */
function guildPerms(v: ViewerContext, guildId: string, roleIds: readonly string[]): bigint {
  const byId = new Map(v.snapshot.roles.map((r) => [r.id, r]));
  const big = (s: string | undefined) => (s && /^\d{1,20}$/.test(s) ? BigInt(s) : 0n);
  let p = big(byId.get(guildId)?.permissions);
  for (const id of roleIds) p |= big(byId.get(id)?.permissions);
  return p & PERM.ADMINISTRATOR ? ALL : p;
}

// ---------------------------------------------------------------------------------------------------------------- motifs

export interface ReasonView {
  id: string;
  label: string;
  active: boolean;
}

export async function listReasons(deps: CenterDeps, opts: { all?: boolean } = {}): Promise<ReasonView[]> {
  const rows = await deps.prisma.moderationReason.findMany({
    where: opts.all ? {} : { active: true },
    orderBy: { label: 'asc' },
    take: 100,
  });
  return rows.map((r) => ({ id: r.id, label: r.label, active: r.active }));
}

export async function addReason(deps: CenterDeps, actor: CenterActor, label: string): Promise<Result<{ reason: ReasonView }>> {
  const clean = cleanMessageText(label).trim();
  if (clean.length < 3 || clean.length > 80) return failure(422, 'motif_invalide', 'Le motif doit contenir de 3 à 80 caractères.');
  if ((await deps.prisma.moderationReason.count()) >= 100) return failure(422, 'trop_de_motifs', 'Limite de 100 motifs atteinte.');
  try {
    const row = await deps.prisma.$transaction(async (tx) => {
      const r = await tx.moderationReason.create({ data: { label: clean, createdByUserId: actor.userId } });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: 'discord_center.moderation_reason_added',
        ...actorAudit(actor),
        targetType: 'moderation_reason',
        targetId: r.id,
        details: {},
      });
      return r;
    });
    return { ok: true, reason: { id: row.id, label: row.label, active: row.active } };
  } catch {
    return failure(409, 'motif_existant', 'Ce motif existe déjà.');
  }
}

export async function setReasonActive(
  deps: CenterDeps,
  actor: CenterActor,
  id: string,
  active: boolean,
): Promise<Result<{ reason: ReasonView }>> {
  const row = await deps.prisma.moderationReason.findUnique({ where: { id } });
  if (!row) return failure(404, 'motif_introuvable', 'Motif introuvable.');
  const up = await deps.prisma.$transaction(async (tx) => {
    const r = await tx.moderationReason.update({ where: { id }, data: { active } });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: active ? 'discord_center.moderation_reason_enabled' : 'discord_center.moderation_reason_disabled',
      ...actorAudit(actor),
      targetType: 'moderation_reason',
      targetId: id,
      details: {},
    });
    return r;
  });
  return { ok: true, reason: { id: up.id, label: up.label, active: up.active } };
}

// ---------------------------------------------------------------------------------------------------------------- aperçu des possibilités

export interface ModerationOverview {
  enabled: { read: boolean; write: boolean };
  /** Droits Discord de l'administrateur et du bot, niveau serveur. */
  you: Record<'timeout' | 'kick' | 'ban' | 'audit', boolean>;
  bot: Record<'timeout' | 'kick' | 'ban' | 'audit', boolean>;
  reasons: ReasonView[];
  phrases: Record<string, string>;
  note: string;
}

export async function moderationOverview(deps: CenterDeps, actor: CenterActor): Promise<Result<{ overview: ModerationOverview }>> {
  try {
    const v = await buildViewer(deps, actor);
    if ('ok' in v) return v;
    const you = guildPerms(v, deps.guildId, v.actorRoleIds);
    const bot = guildPerms(v, deps.guildId, v.snapshot.botRoleIds);
    const f = (p: bigint) => ({
      timeout: has(p, DP.MODERATE_MEMBERS),
      kick: has(p, DP.KICK_MEMBERS),
      ban: has(p, DP.BAN_MEMBERS),
      audit: has(p, DP.VIEW_AUDIT_LOG),
    });
    return {
      ok: true,
      overview: {
        enabled: { read: v.settings.readEnabled, write: v.settings.readEnabled && v.settings.sendEnabled },
        you: f(you),
        bot: f(bot),
        reasons: await listReasons(deps),
        phrases: Object.fromEntries(Object.entries(CONFIRM_PHRASE).map(([k, p]) => [k, p])),
        note: 'Discord n’offre aucune API de signalement aux bots : les signalements ci-dessous sont INTERNES au site.',
      },
    };
  } catch (e) {
    return discordFailure(e);
  }
}

// ---------------------------------------------------------------------------------------------------------------- sanctions

const sanctionInput = z.object({
  action: z.enum(SANCTION_ACTIONS),
  targetId: z.string().regex(/^\d{17,20}$/),
  reasonId: z.string().max(40).nullable().default(null),
  reason: z.string().max(400).default(''),
  durationMinutes: z.number().int().min(1).max(TIMEOUT_MAX_MINUTES).optional(),
  deleteDays: z.number().int().min(0).max(7).default(0),
  channelId: z
    .string()
    .regex(/^\d{17,20}$/)
    .nullable()
    .default(null),
  messageId: z
    .string()
    .regex(/^\d{17,20}$/)
    .nullable()
    .default(null),
});
export type SanctionInput = z.input<typeof sanctionInput>;

export interface SanctionPreview {
  action: SanctionAction;
  target: { id: string; label: string; present: boolean; topRole: string | null };
  reason: string;
  expiresAt: string | null;
  effects: string[];
  confirmPhrase: string | null;
}

interface Assessed {
  data: z.output<typeof sanctionInput>;
  reason: string;
  label: string;
  present: boolean;
  topRole: string | null;
  expiresAt: Date | null;
  effects: string[];
  v: ViewerContext;
}

async function assess(deps: CenterDeps, actor: CenterActor, raw: SanctionInput): Promise<Assessed | CenterFailure> {
  const p = sanctionInput.safeParse(raw);
  if (!p.success) return failure(422, 'sanction_invalide', 'Sanction invalide.');
  const d = p.data;
  const v = await buildViewer(deps, actor, { fresh: true });
  if ('ok' in v) return v;
  if (!v.settings.readEnabled || !v.settings.sendEnabled)
    return failure(
      409,
      'module_desactive',
      'L’écriture du DISCORD CONTROL CENTER est désactivée : aucune sanction ne peut être appliquée.',
    );

  // Motif : texte libre et/ou motif du catalogue ; au moins 5 caractères, texte nettoyé (jamais d'invisibles ni de mention).
  let reason = cleanMessageText(d.reason).replace(/\s+/g, ' ').trim();
  if (d.reasonId) {
    const r = await deps.prisma.moderationReason.findUnique({ where: { id: d.reasonId } });
    if (!r?.active) return failure(422, 'motif_introuvable', 'Motif de modération introuvable ou désactivé.');
    reason = reason ? `${r.label} — ${reason}` : r.label;
  }
  if (reason.length < MODERATION_LIMITS.reasonMin || reason.length > MODERATION_LIMITS.reasonMax)
    return failure(
      422,
      'motif_requis',
      `Un motif de ${MODERATION_LIMITS.reasonMin} à ${MODERATION_LIMITS.reasonMax} caractères est obligatoire.`,
    );

  if (d.targetId === actor.discordId) return failure(403, 'cible_interdite', 'Vous ne pouvez pas vous sanctionner vous-même.');
  if (d.targetId === v.snapshot.botId) return failure(403, 'cible_interdite', 'Le bot ne peut pas être sanctionné.');
  const guild = await deps.discord.getGuildInfo(deps.guildId);
  if (!guild) return failure(502, 'serveur_introuvable', 'Le serveur Discord est introuvable pour le bot.');
  if (guild.ownerId === d.targetId) return failure(403, 'cible_interdite', 'Le propriétaire du serveur ne peut pas être sanctionné.');

  // Droits Discord, recalculés sur des rôles relus EN DIRECT : l'administrateur ET le bot.
  const bit = GUILD_BIT[d.action];
  if (bit !== null) {
    if (!has(guildPerms(v, deps.guildId, v.actorRoleIds), bit))
      return failure(
        403,
        'droit_discord_manquant',
        'Vous n’avez pas ce droit de modération sur Discord : le bot ne l’exercera pas à votre place.',
      );
    if (!has(guildPerms(v, deps.guildId, v.snapshot.botRoleIds), bit))
      return failure(403, 'bot_sans_droit', 'Le bot n’a pas le droit de modération nécessaire sur Discord.', {
        missing: [action2perm(d.action)],
      });
  }

  const member = d.action === 'UNBAN' ? null : await deps.discord.getGuildMember(deps.guildId, d.targetId);
  const needsMember = d.action !== 'BAN' && d.action !== 'UNBAN';
  if (needsMember && !member) return failure(404, 'membre_introuvable', 'Ce membre n’est plus sur le serveur.');
  if (member?.user?.bot && d.action === 'WARN') return failure(422, 'cible_interdite', 'Un robot ne reçoit pas d’avertissement.');

  // Hiérarchie : cible STRICTEMENT sous l'administrateur ET sous le bot (sauf propriétaire du serveur pour l'administrateur).
  let topRole: string | null = null;
  if (member) {
    const pos = new Map(v.snapshot.roles.map((r) => [r.id, r.position]));
    const t = topRolePosition(member.roles, pos);
    const a = topRolePosition(v.actorRoleIds, pos);
    const b = topRolePosition(v.snapshot.botRoleIds, pos);
    topRole = v.snapshot.roles.find((r) => member.roles.includes(r.id) && r.position === t)?.name ?? null;
    if (d.action !== 'WARN') {
      if (guild.ownerId !== actor.discordId && !(t < a))
        return failure(
          403,
          'hierarchie',
          'La hiérarchie des rôles interdit cette sanction : le membre a un rôle égal ou supérieur au vôtre.',
        );
      if (!(t < b))
        return failure(
          403,
          'hierarchie_bot',
          'La hiérarchie des rôles interdit cette sanction : le membre a un rôle égal ou supérieur à celui du bot.',
        );
      if (has(guildPerms(v, deps.guildId, member.roles), PERM.ADMINISTRATOR))
        return failure(403, 'hierarchie', 'Un membre disposant du droit Administrateur ne peut pas être sanctionné depuis le site.');
    }
  }

  const effects: string[] = [];
  let expiresAt: Date | null = null;
  if (d.action === 'TIMEOUT') {
    if (!d.durationMinutes) return failure(422, 'duree_requise', 'Une durée (1 minute à 28 jours) est obligatoire.');
    expiresAt = new Date(deps.now().getTime() + d.durationMinutes * 60_000);
    effects.push(`Le membre ne pourra plus écrire ni parler jusqu’au ${expiresAt.toISOString()}.`);
  }
  if (d.action === 'UNTIMEOUT') effects.push('L’exclusion temporaire en cours sera levée.');
  if (d.action === 'WARN') effects.push('Avertissement INTERNE au site : rien n’est envoyé au membre ni sur Discord.');
  if (d.action === 'KICK') effects.push('Le membre est expulsé du serveur (il peut revenir avec une invitation).');
  if (d.action === 'BAN')
    effects.push(`Le membre est banni${d.deleteDays > 0 ? ` et ses messages des ${d.deleteDays} derniers jours sont supprimés` : ''}.`);
  if (d.action === 'UNBAN') effects.push('Le bannissement est levé (le membre pourra revenir avec une invitation).');
  if (d.action === 'DELETE_MESSAGE') {
    if (!d.channelId || !d.messageId) return failure(422, 'message_requis', 'Salon et message à supprimer requis.');
    const t = await resolveTarget(deps, actor, d.channelId, 'interact', { fresh: true });
    if (!t.ok) return t;
    if (!t.channel.access.you.manage)
      return failure(403, 'droit_discord_manquant', 'Vous n’avez pas le droit « Gérer les messages » dans ce salon sur Discord.');
    if (!t.channel.access.bot.manage)
      return failure(403, 'bot_sans_droit', 'Le bot n’a pas le droit « Gérer les messages » dans ce salon.', {
        missing: ['manage_messages'],
      });
    const msg = await deps.discord.getChannelMessage(d.channelId, d.messageId);
    if (!msg) return failure(404, 'message_introuvable', 'Le message n’existe plus.');
    if (msg.author.id !== d.targetId) return failure(409, 'auteur_different', 'L’auteur du message ne correspond pas au membre indiqué.');
    if (msg.author.id === v.snapshot.botId)
      return failure(422, 'message_du_bot', 'Pour un message d’El Zobbot, utilisez la suppression habituelle du centre de messages.');
    effects.push('Ce message précis est supprimé (jamais en masse).');
  }
  const label =
    (member?.nick ?? member?.user?.global_name ?? member?.user?.username ?? `membre ${d.targetId}`).slice(0, 80) || `membre ${d.targetId}`;
  return { data: d, reason, label, present: member !== null, topRole, expiresAt, effects, v };
}

const action2perm = (a: SanctionAction) =>
  a === 'KICK' ? 'kick_members' : a === 'BAN' || a === 'UNBAN' ? 'ban_members' : 'moderate_members';

export async function prepareSanction(
  deps: CenterDeps,
  actor: CenterActor,
  input: SanctionInput,
): Promise<Result<{ preview: SanctionPreview }>> {
  try {
    const a = await assess(deps, actor, input);
    if ('ok' in a) return a;
    return {
      ok: true,
      preview: {
        action: a.data.action,
        target: { id: a.data.targetId, label: a.label, present: a.present, topRole: a.topRole },
        reason: a.reason,
        expiresAt: a.expiresAt?.toISOString() ?? null,
        effects: a.effects,
        confirmPhrase: CONFIRM_PHRASE[a.data.action] ?? null,
      },
    };
  } catch (e) {
    return discordFailure(e);
  }
}

const KEY = /^[A-Za-z0-9_-]{16,64}$/;

export interface CaseView {
  id: string;
  action: SanctionAction;
  status: 'PENDING' | 'DONE' | 'FAILED';
  targetDiscordId: string;
  targetLabel: string;
  reason: string;
  actorUserId: string;
  channelId: string | null;
  expiresAt: string | null;
  errorCode: string | null;
  createdAt: string;
  replay?: boolean;
}

const PENDING_STALE_MS = 60_000;

/** Applique une sanction : confirmation, hiérarchie et droits relus, anti-doublon par clé, limites, journal en ajout seul, motif au journal d'audit de Discord. */
export async function applySanction(
  deps: CenterDeps,
  actor: CenterActor,
  input: SanctionInput & { idempotencyKey: string; confirm: boolean; phrase?: string | null },
): Promise<Result<{ case: CaseView }>> {
  try {
    if (!KEY.test(input.idempotencyKey)) return failure(422, 'cle_invalide', 'Clé d’idempotence de 16 à 64 caractères requise.');
    if (input.confirm !== true) return failure(422, 'confirmation_requise', 'La sanction doit être confirmée.');
    const a = await assess(deps, actor, input);
    if ('ok' in a) return a;
    const d = a.data;
    const phrase = CONFIRM_PHRASE[d.action];
    if (phrase && input.phrase !== phrase)
      return failure(422, 'confirmation_renforcee', `Confirmation renforcée : recopiez « ${phrase} ».`, { phrase });

    const existing = await deps.prisma.moderationCase.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (existing) {
      if (existing.actorUserId !== actor.userId || existing.action !== d.action || existing.targetDiscordId !== d.targetId)
        return failure(409, 'cle_reutilisee', 'Cette clé d’idempotence est déjà utilisée pour une autre sanction.');
      if (existing.status !== 'PENDING' || deps.now().getTime() - existing.createdAt.getTime() < PENDING_STALE_MS)
        return existing.status === 'PENDING'
          ? failure(409, 'sanction_en_cours', 'Cette sanction est déjà en cours.')
          : { ok: true, case: { ...toCase(existing), replay: true } };
      return failure(
        409,
        'sanction_incertaine',
        'Une sanction précédente est restée incertaine : vérifiez le journal avant de recommencer.',
      );
    }
    // Plafonds comptés ET sanction créée sous verrou advisory par administrateur : pas de dépassement concurrent.
    const limit: { failure: CenterFailure | null } = { failure: null };
    const row = await deps.prisma
      .$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'dcc-moderation-actor:' + actor.userId}))`;
        const since = new Date(deps.now().getTime() - 10 * 60_000);
        const [mine, bans] = await Promise.all([
          tx.moderationCase.count({ where: { actorUserId: actor.userId, createdAt: { gt: since } } }),
          tx.moderationCase.count({ where: { actorUserId: actor.userId, action: 'BAN', createdAt: { gt: since } } }),
        ]);
        if (mine >= MODERATION_LIMITS.perActorPer10Min) {
          limit.failure = failure(429, 'trop_de_sanctions', 'Trop de sanctions en 10 minutes : patientez.');
          return null;
        }
        if (d.action === 'BAN' && bans >= MODERATION_LIMITS.bansPer10Min) {
          limit.failure = failure(429, 'trop_de_bannissements', 'Trop de bannissements en 10 minutes.');
          return null;
        }
        const created = await tx.moderationCase.create({
          data: {
            action: d.action,
            targetDiscordId: d.targetId,
            targetLabel: a.label,
            reasonId: d.reasonId,
            reason: a.reason,
            actorUserId: actor.userId,
            channelId: d.channelId,
            messageId: d.messageId,
            expiresAt: a.expiresAt,
            idempotencyKey: input.idempotencyKey,
          },
        });
        await writeAudit(tx, {
          category: 'SYSTEM',
          action: `discord_center.moderation_${d.action.toLowerCase()}_requested`,
          ...actorAudit(actor),
          targetType: 'discord_member',
          targetId: d.targetId,
          details: { caseId: created.id },
        });
        return created;
      })
      .catch((e: unknown) => {
        if (typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002') return null;
        throw e;
      });
    if (!row) return limit.failure ?? failure(409, 'sanction_en_cours', 'Cette sanction est déjà en cours.');
    const auditReason = `Site — ${actor.username} : ${a.reason}`;
    try {
      switch (d.action) {
        case 'WARN':
          break;
        case 'TIMEOUT':
          await deps.discord.timeoutMember(deps.guildId, d.targetId, a.expiresAt, auditReason);
          break;
        case 'UNTIMEOUT':
          await deps.discord.timeoutMember(deps.guildId, d.targetId, null, auditReason);
          break;
        case 'KICK':
          await deps.discord.kickMember(deps.guildId, d.targetId, auditReason);
          break;
        case 'BAN':
          await deps.discord.banMember(deps.guildId, d.targetId, auditReason, d.deleteDays * 86_400);
          break;
        case 'UNBAN':
          await deps.discord.unbanMember(deps.guildId, d.targetId, auditReason);
          break;
        case 'DELETE_MESSAGE':
          await deps.discord.deleteMessage(d.channelId!, d.messageId!, auditReason);
          break;
      }
      const done = await finishCase(deps, actor, row.id, null);
      return { ok: true, case: toCase(done) };
    } catch (e) {
      const code = failureCode(e);
      const failed = await finishCase(deps, actor, row.id, code);
      const f = discordFailure(e);
      return { ...f, extra: { ...(f.extra ?? {}), caseId: failed.id, status: 'FAILED' } };
    }
  } catch (e) {
    return discordFailure(e);
  }
}

async function finishCase(deps: CenterDeps, actor: CenterActor, id: string, code: string | null) {
  return deps.prisma.$transaction(async (tx) => {
    const row = await tx.moderationCase.update({
      where: { id },
      data: { status: code ? 'FAILED' : 'DONE', errorCode: code, appliedAt: code ? null : deps.now() },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: `discord_center.moderation_${row.action.toLowerCase()}_${code ? 'failed' : 'done'}`,
      ...actorAudit(actor),
      targetType: 'discord_member',
      targetId: row.targetDiscordId,
      details: { caseId: id, ...(code ? { code } : {}) },
    });
    return row;
  });
}

type CaseRow = NonNullable<Awaited<ReturnType<CenterDeps['prisma']['moderationCase']['findUnique']>>>;
const toCase = (r: CaseRow): CaseView => ({
  id: r.id,
  action: r.action as SanctionAction,
  status: r.status as CaseView['status'],
  targetDiscordId: r.targetDiscordId,
  targetLabel: r.targetLabel,
  reason: r.reason,
  actorUserId: r.actorUserId,
  channelId: r.channelId,
  expiresAt: r.expiresAt?.toISOString() ?? null,
  errorCode: r.errorCode,
  createdAt: r.createdAt.toISOString(),
});

/** Historique des sanctions (ajout seul). Les suppressions de message d'un salon devenu invisible à l'administrateur sont masquées. */
export async function listCases(
  deps: CenterDeps,
  actor: CenterActor,
  opts: { targetId?: string; limit?: number } = {},
): Promise<Result<{ items: CaseView[] }>> {
  try {
    if (opts.targetId && !isSnowflake(opts.targetId)) return failure(422, 'identifiant_invalide', 'Identifiant invalide.');
    const v = await buildViewer(deps, actor);
    if ('ok' in v) return v;
    const visible = new Set(
      visibleChannels(v, actor.discordId)
        .filter((c) => !c.blocked)
        .map((c) => c.id),
    );
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
    const rows = await deps.prisma.moderationCase.findMany({
      where: opts.targetId ? { targetDiscordId: opts.targetId } : {},
      orderBy: { createdAt: 'desc' },
      take: limit * 2,
    });
    return {
      ok: true,
      items: rows
        .filter((r) => r.channelId === null || visible.has(r.channelId))
        .slice(0, limit)
        .map(toCase),
    };
  } catch (e) {
    return discordFailure(e);
  }
}

// ---------------------------------------------------------------------------------------------------------------- signalements internes

export interface ReportView {
  id: string;
  channelId: string;
  messageId: string;
  targetDiscordId: string | null;
  note: string;
  status: 'OPEN' | 'DISMISSED' | 'ACTIONED';
  reporterUserId: string;
  createdAt: string;
  handledAt: string | null;
  caseId: string | null;
}
type ReportRow = NonNullable<Awaited<ReturnType<CenterDeps['prisma']['moderationReport']['findUnique']>>>;
const toReport = (r: ReportRow): ReportView => ({
  id: r.id,
  channelId: r.channelId,
  messageId: r.messageId,
  targetDiscordId: r.targetDiscordId,
  note: r.note,
  status: r.status as ReportView['status'],
  reporterUserId: r.reporterUserId,
  createdAt: r.createdAt.toISOString(),
  handledAt: r.handledAt?.toISOString() ?? null,
  caseId: r.caseId,
});

/** Signale un message (identifiants et note seulement, jamais son contenu). Un seul signalement ouvert par message et par administrateur. */
export async function createReport(
  deps: CenterDeps,
  actor: CenterActor,
  input: { channelId: string; messageId: string; note: string },
): Promise<Result<{ report: ReportView }>> {
  try {
    const note = cleanMessageText(input.note).replace(/\s+/g, ' ').trim();
    if (!isSnowflake(input.channelId) || !isSnowflake(input.messageId))
      return failure(422, 'identifiant_invalide', 'Identifiant invalide.');
    if (note.length < 3 || note.length > 500) return failure(422, 'note_invalide', 'La note doit contenir de 3 à 500 caractères.');
    const t = await resolveTarget(deps, actor, input.channelId, 'read');
    if (!t.ok) return t;
    const msg = await deps.discord.getChannelMessage(input.channelId, input.messageId);
    if (!msg) return failure(404, 'message_introuvable', 'Le message n’existe plus.');
    try {
      const row = await deps.prisma.$transaction(async (tx) => {
        const r = await tx.moderationReport.create({
          data: {
            channelId: input.channelId,
            messageId: input.messageId,
            targetDiscordId: msg.author.id,
            reporterUserId: actor.userId,
            note,
          },
        });
        await writeAudit(tx, {
          category: 'SYSTEM',
          action: 'discord_center.report_created',
          ...actorAudit(actor),
          targetType: 'discord_message',
          targetId: input.messageId,
          details: { reportId: r.id },
        });
        return r;
      });
      return { ok: true, report: toReport(row) };
    } catch {
      return failure(409, 'deja_signale', 'Vous avez déjà un signalement ouvert pour ce message.');
    }
  } catch (e) {
    return discordFailure(e);
  }
}

export async function listReports(
  deps: CenterDeps,
  actor: CenterActor,
  opts: { status?: 'OPEN' | 'DISMISSED' | 'ACTIONED' } = {},
): Promise<Result<{ items: ReportView[] }>> {
  try {
    const v = await buildViewer(deps, actor);
    if ('ok' in v) return v;
    const visible = new Set(
      visibleChannels(v, actor.discordId)
        .filter((c) => !c.blocked)
        .map((c) => c.id),
    );
    const rows = await deps.prisma.moderationReport.findMany({
      where: { status: opts.status ?? 'OPEN' },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return {
      ok: true,
      items: rows
        .filter((r) => visible.has(r.channelId))
        .slice(0, 100)
        .map(toReport),
    };
  } catch (e) {
    return discordFailure(e);
  }
}

/** Classe un signalement (une seule fois : mise à jour conditionnelle sur l'état OUVERT). */
export async function resolveReport(
  deps: CenterDeps,
  actor: CenterActor,
  id: string,
  outcome: { status: 'DISMISSED' | 'ACTIONED'; caseId?: string | null },
): Promise<Result<{ report: ReportView }>> {
  try {
    const row = await deps.prisma.moderationReport.findUnique({ where: { id } });
    if (!row) return failure(404, 'signalement_introuvable', 'Signalement introuvable.');
    const v = await buildViewer(deps, actor);
    if ('ok' in v) return v;
    if (!visibleChannels(v, actor.discordId).some((c) => c.id === row.channelId && !c.blocked))
      return failure(404, 'signalement_introuvable', 'Signalement introuvable.');
    if (outcome.caseId) {
      const c = await deps.prisma.moderationCase.findUnique({ where: { id: outcome.caseId } });
      if (!c) return failure(422, 'sanction_introuvable', 'Sanction liée introuvable.');
    }
    const done = await deps.prisma.$transaction(async (tx) => {
      const u = await tx.moderationReport.updateMany({
        where: { id, status: 'OPEN' },
        data: { status: outcome.status, handledByUserId: actor.userId, handledAt: deps.now(), caseId: outcome.caseId ?? null },
      });
      if (u.count !== 1) return false;
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: `discord_center.report_${outcome.status.toLowerCase()}`,
        ...actorAudit(actor),
        targetType: 'moderation_report',
        targetId: id,
        details: {},
      });
      return true;
    });
    if (!done) return failure(409, 'deja_traite', 'Ce signalement est déjà traité.');
    return { ok: true, report: toReport(await deps.prisma.moderationReport.findUniqueOrThrow({ where: { id } })) };
  } catch (e) {
    return discordFailure(e);
  }
}

// ---------------------------------------------------------------------------------------------------------------- journal d'audit Discord

const AUDIT_TYPES: Record<number, string> = {
  20: 'Expulsion',
  22: 'Bannissement',
  23: 'Fin de bannissement',
  24: 'Mise à jour de membre (dont exclusion)',
  72: 'Suppression de message',
};

export interface AuditEntryView {
  id: string;
  type: string;
  userId: string | null;
  targetId: string | null;
  reason: string | null;
}

/** Entrées de modération du journal OFFICIEL du serveur, lues avec le droit du bot ET celui de l'administrateur (« Voir le journal du serveur »). */
export async function moderationAuditLog(deps: CenterDeps, actor: CenterActor): Promise<Result<{ entries: AuditEntryView[] }>> {
  try {
    const v = await buildViewer(deps, actor, { fresh: true });
    if ('ok' in v) return v;
    if (!v.settings.readEnabled) return failure(409, 'module_desactive', 'La lecture est désactivée.');
    if (!has(guildPerms(v, deps.guildId, v.actorRoleIds), DP.VIEW_AUDIT_LOG))
      return failure(403, 'droit_discord_manquant', 'Vous n’avez pas le droit « Voir le journal du serveur » sur Discord.');
    if (!has(guildPerms(v, deps.guildId, v.snapshot.botRoleIds), DP.VIEW_AUDIT_LOG))
      return failure(403, 'bot_sans_droit', 'Le bot n’a pas le droit « Voir le journal du serveur ».', { missing: ['view_audit_log'] });
    const raw: AuditLogEntry[] = await deps.discord.listAuditLog(deps.guildId, { limit: 100 });
    return {
      ok: true,
      entries: raw
        .filter((e) => e.actionType in AUDIT_TYPES)
        .slice(0, 50)
        .map((e) => ({
          id: e.id,
          type: AUDIT_TYPES[e.actionType] ?? 'Autre',
          userId: e.userId,
          targetId: e.targetId,
          reason: e.reason ? cleanMessageText(e.reason).slice(0, 200) : null,
        })),
    };
  } catch (e) {
    return discordFailure(e);
  }
}
