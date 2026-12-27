import { z } from 'zod';
import { writeAudit } from '../audit';
import { escapeMarkdown } from '../events/embed';
import { failure, type CenterActor, type CenterDeps, type CenterFailure } from '../discord-center/context';
import { DISCORD_BANNERS, bannerImage, type DiscordBanner } from '../discord/icon-thumb';
import { isSnowflake } from '../discord/snowflake';
import type { DiscordMessageBody } from '../discord/types';
import { isSelfAssignableRole } from './role-policy';
import { AUTO_ROLE_REFUSAL, blockedAutoRoles } from './self-roles';

/** Accueil et intégration (13.7.5) : message de bienvenue/départ, règlement à valider, parcours d'intégration, rôles en libre-service. */
export const WELCOME_VARIABLES = {
  membre: 'Pseudo du membre (neutralisé)',
  serveur: 'Nom du serveur',
  nombre: 'Nombre de membres',
  date: 'Date du jour (heure du clan)',
} as const;
export type WelcomeVariable = keyof typeof WELCOME_VARIABLES;
const VAR = /\{(\w{1,20})\}/g;

const clean = (s: string) => s.replace(/[\p{Cc}\p{Cf}]/gu, (c) => (c === '\n' ? '\n' : ''));

export const messageSchema = z
  .object({
    title: z.string().max(100).default(''),
    description: z.string().max(1500).default(''),
    color: z.number().int().min(0).max(0xffffff).default(0x3fa7a0),
    footer: z.string().max(100).default(''),
    banner: z
      .enum(DISCORD_BANNERS as unknown as [string, ...string[]])
      .nullable()
      .default(null),
  })
  .strict();
export type WelcomeMessage = z.infer<typeof messageSchema>;

export const stepSchema = z
  .object({ id: z.string().regex(/^[a-z0-9_-]{2,24}$/), title: z.string().trim().min(1).max(80), text: z.string().max(600) })
  .strict();

export const welcomeInputSchema = z
  .object({
    enabled: z.boolean(),
    welcomeChannelId: z.string().nullable(),
    welcomeMessage: messageSchema,
    leaveEnabled: z.boolean(),
    leaveChannelId: z.string().nullable(),
    leaveMessage: messageSchema,
    rulesChannelId: z.string().nullable(),
    rulesText: z.string().max(3000),
    rulesRoleId: z.string().nullable(),
    steps: z.array(stepSchema).max(8),
    selfRoleIds: z.array(z.string()).max(20),
  })
  .strict();
export type WelcomeInput = z.infer<typeof welcomeInputSchema>;

export function validateTemplate(text: string): { ok: true } | { ok: false; unknown: string } {
  for (const m of text.matchAll(VAR)) {
    const name = m[1] ?? '';
    if (!(name in WELCOME_VARIABLES)) return { ok: false, unknown: name };
  }
  return { ok: true };
}

/** Rendu : variables seulement (jamais de mention brute), valeurs neutralisées, texte borné. */
export function renderWelcome(text: string, vars: Partial<Record<WelcomeVariable, string>>, max = 1500): string {
  const out = clean(text).replace(VAR, (_all, name: string) => escapeMarkdown(vars[name as WelcomeVariable] ?? ''));
  return [...out].slice(0, max).join('');
}

export interface WelcomeContext {
  memberName: string;
  guildName: string;
  memberCount: number;
  now: Date;
  siteUrl?: string;
}

export function buildWelcomeBody(
  msg: WelcomeMessage,
  c: WelcomeContext,
  kind: 'welcome' | 'leave',
  components?: unknown[],
): DiscordMessageBody {
  const vars = {
    membre: c.memberName,
    serveur: c.guildName,
    nombre: String(c.memberCount),
    date: new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'Europe/Paris' }).format(c.now),
  };
  const image = msg.banner ? bannerImage(c.siteUrl, msg.banner as DiscordBanner) : null;
  const embed = {
    title: renderWelcome(msg.title, vars, 100) || undefined,
    description: renderWelcome(msg.description, vars, 1500) || undefined,
    color: msg.color,
    footer: msg.footer ? { text: renderWelcome(msg.footer, vars, 100) } : { text: kind === 'welcome' ? 'Bienvenue' : 'À bientôt' },
    ...(image ? { image } : {}),
  };
  return { embeds: [embed], allowed_mentions: { parse: [], roles: [], users: [] }, ...(components ? { components } : {}) };
}

export async function getWelcomeConfig(prisma: CenterDeps['prisma']) {
  const row = await prisma.welcomeConfig.findUnique({ where: { id: 'welcome' } });
  const parse = (v: unknown) => messageSchema.safeParse(v ?? {}).data ?? messageSchema.parse({});
  return {
    enabled: row?.enabled ?? false,
    welcomeChannelId: row?.welcomeChannelId ?? null,
    welcomeMessage: parse(row?.welcomeMessage),
    leaveEnabled: row?.leaveEnabled ?? false,
    leaveChannelId: row?.leaveChannelId ?? null,
    leaveMessage: parse(row?.leaveMessage),
    rulesChannelId: row?.rulesChannelId ?? null,
    rulesText: row?.rulesText ?? '',
    rulesRoleId: row?.rulesRoleId ?? null,
    rulesMessageId: row?.rulesMessageId ?? null,
    steps: z.array(stepSchema).safeParse(row?.steps ?? []).data ?? [],
    selfRoleIds: row?.selfRoleIds ?? [],
  };
}

/** Enregistrement : salons existants et publiables par le bot, rôles inoffensifs et sous le bot, variables connues, aucune mention collective. */
export async function saveWelcomeConfig(deps: CenterDeps, actor: CenterActor, input: WelcomeInput): Promise<{ ok: true } | CenterFailure> {
  for (const t of [input.welcomeMessage, input.leaveMessage].flatMap((m) => [m.title, m.description, m.footer, input.rulesText]))
    if (!validateTemplate(t).ok)
      return failure(
        422,
        'variable_inconnue',
        'Une variable inconnue figure dans un message : utilisez {membre}, {serveur}, {nombre} ou {date}.',
      );
  const [channels, roles, bot] = await Promise.all([
    deps.discord.listManagedChannels(deps.guildId),
    deps.discord.getGuildRoles(deps.guildId),
    deps.discord.getBotUser(),
  ]);
  for (const id of [input.welcomeChannelId, input.leaveChannelId, input.rulesChannelId])
    if (id !== null && (!isSnowflake(id) || !channels.some((c) => c.id === id && (c.type === 0 || c.type === 5))))
      return failure(422, 'salon_invalide', 'Un salon choisi n’existe pas ou n’est pas un salon textuel.');
  const botMember = bot ? await deps.discord.getGuildMember(deps.guildId, bot.id) : null;
  const botTop = Math.max(-1, ...(botMember?.roles ?? []).map((id) => roles.find((r) => r.id === id)?.position ?? -1));
  const autoIds = [...input.selfRoleIds, ...(input.rulesRoleId ? [input.rulesRoleId] : [])];
  const blockedSave = await blockedAutoRoles(deps.prisma, autoIds);
  if (autoIds.some((id) => blockedSave.has(id))) return failure(422, 'role_interdit', AUTO_ROLE_REFUSAL);
  for (const id of autoIds) {
    const r = roles.find((x) => x.id === id);
    if (!r || !isSelfAssignableRole(r, deps.guildId, botTop))
      return failure(
        422,
        'role_interdit',
        `Le rôle « ${r?.name ?? id} » ne peut pas être attribué automatiquement (sensible, géré ou au-dessus du bot).`,
      );
  }
  await deps.prisma.$transaction(async (tx) => {
    const data = {
      enabled: input.enabled,
      welcomeChannelId: input.welcomeChannelId,
      welcomeMessage: input.welcomeMessage,
      leaveEnabled: input.leaveEnabled,
      leaveChannelId: input.leaveChannelId,
      leaveMessage: input.leaveMessage,
      rulesChannelId: input.rulesChannelId,
      rulesText: input.rulesText,
      rulesRoleId: input.rulesRoleId,
      steps: input.steps,
      selfRoleIds: [...new Set(input.selfRoleIds)],
      updatedBy: actor.userId,
    };
    await tx.welcomeConfig.upsert({ where: { id: 'welcome' }, update: data, create: { id: 'welcome', ...data } });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'server_manager.welcome.save',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      ip: actor.ip ?? null,
      targetType: 'welcome',
      details: { fields: ['config'] },
    });
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------------------------- intégration

export const ONBOARDING_BUTTON = 'mgr';
export const onboardingId = (action: 'rules' | 'step' | 'selfrole', arg?: string) => (arg ? `mgr:${action}:${arg}` : `mgr:${action}`);
export function parseOnboardingId(id: string): { action: 'rules' | 'step' | 'selfrole'; arg: string | null } | null {
  const [p, a, arg, extra] = id.split(':');
  if (p !== 'mgr' || extra !== undefined || (a !== 'rules' && a !== 'step' && a !== 'selfrole')) return null;
  if (arg !== undefined && !/^[A-Za-z0-9_-]{1,40}$/.test(arg)) return null;
  return { action: a, arg: arg ?? null };
}

/** Rangée de boutons du règlement : valider, + étapes. Rien n'est attribué à l'affichage. */
export function rulesComponents(hasRole: boolean): unknown[] {
  return [
    {
      type: 1,
      components: [
        {
          type: 2,
          style: 3,
          label: hasRole ? 'J’accepte le règlement et je rejoins' : 'J’ai lu et j’accepte le règlement',
          custom_id: onboardingId('rules'),
        },
      ],
    },
  ];
}

export async function startOnboarding(prisma: CenterDeps['prisma'], discordId: string): Promise<void> {
  if (!isSnowflake(discordId)) return;
  await prisma.onboardingProgress.upsert({ where: { discordId }, update: {}, create: { discordId } });
}

export type OnboardingResult = { ok: true; done: string[]; completed: boolean; roleGranted: boolean } | CenterFailure;

/** Valide une étape (ou le règlement) : idempotent ; le rôle du règlement est revérifié à l'attribution. */
export async function completeOnboardingStep(
  deps: CenterDeps,
  discordId: string,
  what: { kind: 'rules' } | { kind: 'step'; stepId: string },
): Promise<OnboardingResult> {
  if (!isSnowflake(discordId)) return failure(422, 'membre_invalide', 'Identifiant invalide.');
  const cfg = await getWelcomeConfig(deps.prisma);
  if (!cfg.enabled) return failure(409, 'module_desactive', 'L’intégration est désactivée.');
  if (what.kind === 'step' && !cfg.steps.some((s) => s.id === what.stepId)) return failure(404, 'etape_inconnue', 'Étape inconnue.');
  const now = deps.now();
  let roleGranted = false;
  if (what.kind === 'rules' && cfg.rulesRoleId) {
    const [roles, bot] = await Promise.all([deps.discord.getGuildRoles(deps.guildId), deps.discord.getBotUser()]);
    const botMember = bot ? await deps.discord.getGuildMember(deps.guildId, bot.id) : null;
    const botTop = Math.max(-1, ...(botMember?.roles ?? []).map((id) => roles.find((r) => r.id === id)?.position ?? -1));
    const role = roles.find((r) => r.id === cfg.rulesRoleId);
    if (!role || !isSelfAssignableRole(role, deps.guildId, botTop) || (await blockedAutoRoles(deps.prisma, [role.id])).size > 0)
      return failure(
        409,
        'role_interdit',
        'Le rôle du règlement n’est plus attribuable automatiquement : un responsable doit revoir la configuration.',
      );
    const member = await deps.discord.getGuildMember(deps.guildId, discordId);
    if (!member) return failure(404, 'membre_introuvable', 'Vous n’êtes pas membre du serveur.');
    if (!member.roles.includes(role.id)) {
      await deps.discord.addMemberRole(deps.guildId, discordId, role.id, 'EL ZOBIUM · validation du règlement');
      roleGranted = true;
    }
  }
  const row = await deps.prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'onboarding:' + discordId}))`;
    const cur = await tx.onboardingProgress.upsert({ where: { discordId }, update: {}, create: { discordId } });
    const done = new Set(cur.stepsDone);
    if (what.kind === 'step') done.add(what.stepId);
    const rulesAcceptedAt = what.kind === 'rules' ? (cur.rulesAcceptedAt ?? now) : cur.rulesAcceptedAt;
    const allSteps = cfg.steps.every((s) => done.has(s.id));
    const complete = allSteps && (cfg.rulesChannelId === null || rulesAcceptedAt !== null);
    return tx.onboardingProgress.update({
      where: { discordId },
      data: { stepsDone: [...done], rulesAcceptedAt, completedAt: complete ? (cur.completedAt ?? now) : null },
    });
  });
  return { ok: true, done: row.stepsDone, completed: row.completedAt !== null, roleGranted };
}

/** Rôle en libre-service : seulement ceux de la liste ET encore inoffensifs ; bascule (ajout/retrait). */
export async function toggleSelfRole(
  deps: CenterDeps,
  discordId: string,
  roleId: string,
): Promise<{ ok: true; added: boolean } | CenterFailure> {
  if (!isSnowflake(discordId) || !isSnowflake(roleId)) return failure(422, 'identifiant_invalide', 'Identifiant invalide.');
  const cfg = await getWelcomeConfig(deps.prisma);
  if (!cfg.enabled || !cfg.selfRoleIds.includes(roleId))
    return failure(403, 'role_non_propose', 'Ce rôle n’est pas proposé en libre-service.');
  const [roles, bot, member] = await Promise.all([
    deps.discord.getGuildRoles(deps.guildId),
    deps.discord.getBotUser(),
    deps.discord.getGuildMember(deps.guildId, discordId),
  ]);
  if (!member) return failure(404, 'membre_introuvable', 'Vous n’êtes pas membre du serveur.');
  const botMember = bot ? await deps.discord.getGuildMember(deps.guildId, bot.id) : null;
  const botTop = Math.max(-1, ...(botMember?.roles ?? []).map((id) => roles.find((r) => r.id === id)?.position ?? -1));
  const role = roles.find((r) => r.id === roleId);
  if (!role || !isSelfAssignableRole(role, deps.guildId, botTop) || (await blockedAutoRoles(deps.prisma, [roleId])).size > 0)
    return failure(403, 'role_interdit', 'Ce rôle n’est plus attribuable automatiquement.');
  if (member.roles.includes(roleId)) {
    await deps.discord.removeMemberRole(deps.guildId, discordId, roleId, 'EL ZOBIUM · rôle en libre-service');
    return { ok: true, added: false };
  }
  await deps.discord.addMemberRole(deps.guildId, discordId, roleId, 'EL ZOBIUM · rôle en libre-service');
  return { ok: true, added: true };
}

/** Suivi : nombre de membres par étape (aucune identité). */
export async function onboardingStats(prisma: CenterDeps['prisma']) {
  const cfg = await getWelcomeConfig(prisma);
  const rows = await prisma.onboardingProgress.findMany({
    select: { stepsDone: true, rulesAcceptedAt: true, completedAt: true },
    take: 20_000,
  });
  return {
    total: rows.length,
    completed: rows.filter((r) => r.completedAt).length,
    rulesAccepted: rows.filter((r) => r.rulesAcceptedAt).length,
    steps: cfg.steps.map((s) => ({ id: s.id, title: s.title, done: rows.filter((r) => r.stepsDone.includes(s.id)).length })),
  };
}
