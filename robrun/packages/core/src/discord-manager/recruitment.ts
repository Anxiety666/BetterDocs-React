import { z } from 'zod';
import { writeAudit } from '../audit';
import { failure, type CenterDeps, type CenterFailure } from '../discord-center/context';
import { escapeMarkdown } from '../events/embed';
import { isSnowflake } from '../discord/snowflake';
import { isSelfAssignableRole } from './role-policy';
import { blockedAutoRoles } from './self-roles';
import { bump } from './stats';

/** Centre de recrutement (13.7.5) : formulaire configurable, suivi, notes internes RÉSERVÉES aux responsables, décision et rôle d'acceptation. */
export const APPLICATION_STATUSES = ['NEW', 'HOLD', 'ACCEPTED', 'REFUSED'] as const;
export const RECRUITMENT_BUTTON = 'rec';

export const recruitmentQuestionSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9_-]{2,24}$/),
    label: z.string().trim().min(2).max(45),
    required: z.boolean().default(true),
    maxLength: z.number().int().min(10).max(1000).default(400),
  })
  .strict();

export const recruitmentInputSchema = z
  .object({
    enabled: z.boolean(),
    questions: z.array(recruitmentQuestionSchema).min(1).max(5),
    notifyChannelId: z.string().nullable(),
    acceptRoleId: z.string().nullable(),
    acceptedTemplate: z.string().max(600),
    refusedTemplate: z.string().max(600),
  })
  .strict();
export type RecruitmentInput = z.infer<typeof recruitmentInputSchema>;

export interface RecruiterViewer {
  userId: string;
  discordId: string;
  username: string;
  ip?: string | null;
}

const clean = (s: string) => s.replace(/[\p{Cc}\p{Cf}]/gu, (c) => (c === '\n' ? '\n' : '')).trim();
const render = (t: string, vars: { membre: string; serveur: string }) =>
  clean(t)
    .replace(/\{(\w+)\}/g, (_a, n: string) => (n === 'membre' || n === 'serveur' ? escapeMarkdown(vars[n]) : ''))
    .slice(0, 600);

export async function getRecruitmentConfig(prisma: CenterDeps['prisma']) {
  const row = await prisma.recruitmentConfig.findUnique({ where: { id: 'recruitment' } });
  return {
    enabled: row?.enabled ?? false,
    questions: recruitmentQuestionSchema.array().safeParse(row?.questions ?? []).data ?? [],
    notifyChannelId: row?.notifyChannelId ?? null,
    acceptRoleId: row?.acceptRoleId ?? null,
    acceptedTemplate: row?.acceptedTemplate ?? '',
    refusedTemplate: row?.refusedTemplate ?? '',
  };
}

async function botTop(deps: CenterDeps, roles: { id: string; position: number }[]) {
  const bot = await deps.discord.getBotUser();
  const member = bot ? await deps.discord.getGuildMember(deps.guildId, bot.id) : null;
  return Math.max(-1, ...(member?.roles ?? []).map((id) => roles.find((r) => r.id === id)?.position ?? -1));
}

export async function saveRecruitmentConfig(
  deps: CenterDeps,
  viewer: RecruiterViewer,
  input: RecruitmentInput,
): Promise<{ ok: true } | CenterFailure> {
  for (const t of [input.acceptedTemplate, input.refusedTemplate])
    for (const m of t.matchAll(/\{(\w+)\}/g))
      if (m[1] !== 'membre' && m[1] !== 'serveur') return failure(422, 'variable_inconnue', 'Variables permises : {membre} et {serveur}.');
  const [channels, roles] = await Promise.all([deps.discord.listManagedChannels(deps.guildId), deps.discord.getGuildRoles(deps.guildId)]);
  if (input.notifyChannelId !== null && !channels.some((c) => c.id === input.notifyChannelId && (c.type === 0 || c.type === 5)))
    return failure(422, 'salon_invalide', 'Le salon de notification n’existe pas ou n’est pas textuel.');
  if (input.acceptRoleId !== null) {
    const role = roles.find((r) => r.id === input.acceptRoleId);
    if (
      !role ||
      !isSelfAssignableRole(role, deps.guildId, await botTop(deps, roles)) ||
      (await blockedAutoRoles(deps.prisma, [role.id])).size > 0
    )
      return failure(422, 'role_interdit', 'Ce rôle ne peut pas être attribué automatiquement (sensible, géré ou au-dessus du bot).');
  }
  await deps.prisma.$transaction(async (tx) => {
    const data = { ...input, updatedBy: viewer.userId };
    await tx.recruitmentConfig.upsert({ where: { id: 'recruitment' }, update: data, create: { id: 'recruitment', ...data } });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'server_manager.recruitment.save',
      actorDiscordId: viewer.discordId,
      actorName: viewer.username,
      ip: viewer.ip ?? null,
      targetType: 'recruitment',
    });
  });
  return { ok: true };
}

export type ApplicationSubmitResult = { ok: true; id: string; number: number } | CenterFailure;

/** Dépôt d'une candidature : une seule en cours par personne, réponses validées et bornées. */
export async function submitApplication(
  deps: CenterDeps,
  discordId: string,
  answers: Record<string, string>,
): Promise<ApplicationSubmitResult> {
  if (!isSnowflake(discordId)) return failure(422, 'membre_invalide', 'Identifiant invalide.');
  const cfg = await getRecruitmentConfig(deps.prisma);
  if (!cfg.enabled) return failure(409, 'recrutement_ferme', 'Le recrutement est fermé.');
  const out: { id: string; answer: string }[] = [];
  for (const q of cfg.questions) {
    const a = clean(answers[q.id] ?? '').slice(0, q.maxLength);
    if (q.required && a.length === 0) return failure(422, 'reponse_requise', `Réponse obligatoire : ${q.label}`);
    out.push({ id: q.id, answer: a });
  }
  const row = await deps.prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'application:' + discordId}))`;
    const open = await tx.application.count({ where: { applicantDiscordId: discordId, status: { in: ['NEW', 'HOLD'] } } });
    if (open > 0) return null;
    return tx.application.create({ data: { applicantDiscordId: discordId, answers: out } });
  });
  if (!row) return failure(409, 'candidature_en_cours', 'Vous avez déjà une candidature en cours d’examen.');
  await bump(deps.prisma, 'applications', 'guild', deps.now()).catch(() => undefined);
  return { ok: true, id: row.id, number: row.number };
}

/** Message à l'équipe : numéro seulement (aucune réponse du candidat dans un salon). */
export function applicationNotifyBody(number: number) {
  return {
    embeds: [
      {
        title: `Nouvelle candidature n° ${number}`,
        description: 'Consultez-la dans le centre de recrutement du site.',
        color: 0x3fa7a0,
        footer: { text: `Candidature n° ${number}` },
      },
    ],
    allowed_mentions: { parse: [] as 'everyone'[], roles: [] as string[], users: [] as string[] },
  };
}

export async function listApplications(deps: CenterDeps, f: { status?: string } = {}) {
  const rows = await deps.prisma.application.findMany({
    where: f.status && (APPLICATION_STATUSES as readonly string[]).includes(f.status) ? { status: f.status } : {},
    orderBy: { createdAt: 'desc' },
    take: 300,
    include: { _count: { select: { notes: true } } },
  });
  const users = await deps.prisma.user.findMany({
    where: { discordId: { in: rows.map((r) => r.applicantDiscordId) } },
    select: { discordId: true, username: true, globalName: true },
  });
  const byId = new Map(users.map((u) => [u.discordId, u]));
  return {
    ok: true as const,
    applications: rows.map((r) => ({
      id: r.id,
      number: r.number,
      applicant: byId.get(r.applicantDiscordId)?.globalName ?? byId.get(r.applicantDiscordId)?.username ?? 'Ancien membre',
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      decidedAt: r.decidedAt?.toISOString() ?? null,
      notes: r._count.notes,
      version: r.version,
    })),
  };
}

/** Fiche d'une candidature ; `withNotes` (droit `discord.recruitment.review`) ajoute les notes internes. Profil, grades et rôles du candidat inclus s'il est connu. */
export async function getApplication(deps: CenterDeps, id: string, withNotes: boolean) {
  if (!/^[a-z0-9]{20,32}$/.test(id)) return failure(404, 'candidature_introuvable', 'Candidature introuvable.');
  const a = await deps.prisma.application.findUnique({ where: { id }, include: { notes: { orderBy: { createdAt: 'asc' } } } });
  if (!a) return failure(404, 'candidature_introuvable', 'Candidature introuvable.');
  const [user, roles] = await Promise.all([
    deps.prisma.user.findUnique({
      where: { discordId: a.applicantDiscordId },
      select: { id: true, username: true, globalName: true, roleIds: true, joinedGuildAt: true, inGuild: true },
    }),
    deps.prisma.discordRole.findMany({ select: { id: true, name: true } }),
  ]);
  const names = new Map(roles.map((r) => [r.id, r.name]));
  const authorIds = [...new Set(a.notes.map((n) => n.authorUserId).filter((x): x is string => x !== null))];
  const authors = withNotes
    ? await deps.prisma.user.findMany({ where: { id: { in: authorIds } }, select: { id: true, username: true } })
    : [];
  return {
    ok: true as const,
    application: {
      id: a.id,
      number: a.number,
      status: a.status,
      answers: a.answers,
      publicReason: a.publicReason,
      createdAt: a.createdAt.toISOString(),
      decidedAt: a.decidedAt?.toISOString() ?? null,
      version: a.version,
      profile: user
        ? {
            userId: user.id,
            name: user.globalName ?? user.username,
            inGuild: user.inGuild,
            joinedAt: user.joinedGuildAt?.toISOString() ?? null,
            roles: user.roleIds.map((r) => names.get(r)).filter((x): x is string => Boolean(x)),
          }
        : null,
      notes: withNotes
        ? a.notes.map((n) => ({
            id: n.id,
            text: n.text,
            at: n.createdAt.toISOString(),
            author: authors.find((u) => u.id === n.authorUserId)?.username ?? null,
          }))
        : [],
    },
  };
}

export async function addNote(deps: CenterDeps, viewer: RecruiterViewer, id: string, text: string): Promise<{ ok: true } | CenterFailure> {
  const t = clean(text).slice(0, 1000);
  if (t.length < 2) return failure(422, 'note_vide', 'La note est vide.');
  const a = await deps.prisma.application.findUnique({ where: { id: /^[a-z0-9]{20,32}$/.test(id) ? id : '-' }, select: { id: true } });
  if (!a) return failure(404, 'candidature_introuvable', 'Candidature introuvable.');
  await deps.prisma.$transaction(async (tx) => {
    await tx.applicationNote.create({ data: { applicationId: a.id, authorUserId: viewer.userId, text: t } });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'server_manager.recruitment.note',
      actorDiscordId: viewer.discordId,
      actorName: viewer.username,
      ip: viewer.ip ?? null,
      targetType: 'application',
      targetId: a.id,
    });
  });
  return { ok: true };
}

export type ApplicationDecision = 'ACCEPTED' | 'REFUSED' | 'HOLD';

export async function decideApplication(
  deps: CenterDeps,
  viewer: RecruiterViewer,
  id: string,
  expectedVersion: number,
  decision: ApplicationDecision,
  publicReason: string,
): Promise<{ ok: true; roleGranted: boolean; dmSent: boolean } | CenterFailure> {
  const a = await deps.prisma.application.findUnique({ where: { id: /^[a-z0-9]{20,32}$/.test(id) ? id : '-' } });
  if (!a) return failure(404, 'candidature_introuvable', 'Candidature introuvable.');
  if (a.version !== expectedVersion) return failure(409, 'perime', 'Cette candidature a été modifiée entre-temps : rechargez-la.');
  if (a.status === 'ACCEPTED' || a.status === 'REFUSED') return failure(409, 'deja_decidee', 'Cette candidature est déjà tranchée.');
  const reason = clean(publicReason).slice(0, 200);
  if (decision === 'REFUSED' && reason.length < 3) return failure(422, 'motif_requis', 'Indiquez un motif (visible du candidat).');
  const cfg = await getRecruitmentConfig(deps.prisma);
  let roleGranted = false;
  let grantRoleId: string | null = null;
  if (decision === 'ACCEPTED' && cfg.acceptRoleId) {
    const roles = await deps.discord.getGuildRoles(deps.guildId);
    const role = roles.find((r) => r.id === cfg.acceptRoleId);
    if (
      !role ||
      !isSelfAssignableRole(role, deps.guildId, await botTop(deps, roles)) ||
      (await blockedAutoRoles(deps.prisma, [role.id])).size > 0
    )
      return failure(409, 'role_interdit', 'Le rôle d’acceptation n’est plus attribuable automatiquement : revoyez la configuration.');
    const member = await deps.discord.getGuildMember(deps.guildId, a.applicantDiscordId);
    if (member && !member.roles.includes(role.id)) grantRoleId = role.id;
  }
  const now = deps.now();
  const r = await deps.prisma.$transaction(async (tx) => {
    const done = await tx.application.updateMany({
      where: { id: a.id, version: expectedVersion },
      data: {
        status: decision,
        decidedByUserId: decision === 'HOLD' ? null : viewer.userId,
        decidedAt: decision === 'HOLD' ? null : now,
        publicReason: reason || null,
        version: { increment: 1 },
      },
    });
    if (done.count !== 1) return false;
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: `server_manager.recruitment.${decision.toLowerCase()}`,
      actorDiscordId: viewer.discordId,
      actorName: viewer.username,
      ip: viewer.ip ?? null,
      targetType: 'application',
      targetId: a.id,
    });
    return true;
  });
  if (!r) return failure(409, 'perime', 'Cette candidature a été modifiée entre-temps : rechargez-la.');
  // Le rôle n'est donné QU'APRÈS la décision enregistrée (une décision concurrente « refusée » ne peut plus aboutir à un rôle accordé).
  if (grantRoleId) {
    try {
      await deps.discord.addMemberRole(deps.guildId, a.applicantDiscordId, grantRoleId, `EL ZOBIUM · candidature n° ${a.number} acceptée`);
      roleGranted = true;
    } catch {
      roleGranted = false; // la décision reste valable ; le responsable voit « rôle non attribué » et peut l'attribuer à la main
    }
  }
  let dmSent = false;
  if (decision !== 'HOLD') {
    const tpl = decision === 'ACCEPTED' ? cfg.acceptedTemplate : cfg.refusedTemplate;
    const text = render(
      tpl ||
        (decision === 'ACCEPTED'
          ? 'Bienvenue, {membre} : votre candidature est acceptée.'
          : 'Bonjour {membre}, votre candidature n’a pas été retenue.'),
      {
        membre: 'candidat',
        serveur: 'le serveur',
      },
    );
    try {
      const dm = await deps.discord.createDmChannel(a.applicantDiscordId);
      await deps.discord.createMessage(
        dm.id,
        {
          embeds: [
            {
              title: `Candidature n° ${a.number}`,
              description: `${text}${reason && decision === 'REFUSED' ? `\n\nMotif : ${escapeMarkdown(reason)}` : ''}`.slice(0, 2000),
              color: decision === 'ACCEPTED' ? 0x3fa76a : 0xa7623f,
            },
          ],
          allowed_mentions: { parse: [], roles: [], users: [] },
        },
        `rec-${a.id}-${decision}`,
      );
      dmSent = true;
    } catch {
      dmSent = false; // messages privés fermés : la décision reste valable
    }
  }
  return { ok: true, roleGranted, dmSent };
}

export async function recruitmentStats(prisma: CenterDeps['prisma']) {
  const rows = await prisma.application.groupBy({ by: ['status'], _count: { _all: true } });
  const get = (s: string) => rows.find((r) => r.status === s)?._count._all ?? 0;
  return { ok: true as const, new: get('NEW'), hold: get('HOLD'), accepted: get('ACCEPTED'), refused: get('REFUSED') };
}
