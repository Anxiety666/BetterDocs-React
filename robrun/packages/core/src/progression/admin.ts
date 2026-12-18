import { createHash } from 'node:crypto';
import type { Db, PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import {
  CHALLENGE_PERIODS,
  CLAN_METRICS,
  GOAL_SUGGESTIONS,
  METRICS,
  RARITIES,
  SYSTEM_CHALLENGES,
  XP_RULE_KEYS,
  periodWindow,
  ruleDef,
  VARIABLE_RULES,
  type ChallengePeriod,
  type ClanMetricKey,
  type MetricKey,
  type Rarity,
} from './catalog';
import { loadUserData, metricValue } from './data';
import { loadConfig, reconcileUser, type HistoryEntry } from './engine';

/** Acteur d'une action d'administration (toujours un administrateur identifié : jamais d'acteur anonyme). */
export interface ProgressionActor {
  discordId: string;
  name: string;
}

export class ProgressionError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 422,
  ) {
    super(message);
  }
}

const FEATURES = ['challenges', 'titles', 'goals', 'trophies'] as const;
export type ProgressionFeature = (typeof FEATURES)[number];
export const PROGRESSION_FEATURES: readonly ProgressionFeature[] = FEATURES;

const isChannel = (v: string): boolean => /^[0-9]{15,25}$/.test(v);

// ---------------------------------------------------------------------------------------------------------- réglages
export interface SettingsInput {
  enabled?: boolean;
  rankingsEnabled?: boolean;
  seasonsEnabled?: boolean;
  minAttendeesForXp?: number;
  notifyChannelId?: string | null;
  notifyLevelUps?: boolean;
  notifyTrophies?: boolean;
  notifyGoals?: boolean;
  notifyMinLevel?: number;
  notifyMinRarity?: Rarity;
  disabledFeatures?: string[];
}

export async function saveSettings(prisma: PrismaClient, input: SettingsInput, actor: ProgressionActor, now: Date = new Date()) {
  if (
    input.minAttendeesForXp !== undefined &&
    !(Number.isInteger(input.minAttendeesForXp) && input.minAttendeesForXp >= 1 && input.minAttendeesForXp <= 50)
  )
    throw new ProgressionError('minAttendees', 'Le nombre minimal de présences doit être compris entre 1 et 50.');
  if (
    input.notifyMinLevel !== undefined &&
    !(Number.isInteger(input.notifyMinLevel) && input.notifyMinLevel >= 1 && input.notifyMinLevel <= 100)
  )
    throw new ProgressionError('notifyMinLevel', 'Le niveau minimal doit être compris entre 1 et 100.');
  if (input.notifyMinRarity !== undefined && !RARITIES.includes(input.notifyMinRarity))
    throw new ProgressionError('rarity', 'Rareté inconnue.');
  if (input.notifyChannelId && !isChannel(input.notifyChannelId)) throw new ProgressionError('channel', 'Identifiant de salon invalide.');
  if (input.disabledFeatures?.some((f) => !(FEATURES as readonly string[]).includes(f)))
    throw new ProgressionError('feature', 'Fonction inconnue.');

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('xp:settings'))`;
    const cur = await tx.progressionSettings.findUnique({ where: { id: 1 } });
    const data = {
      ...(input.enabled !== undefined && { enabled: input.enabled }),
      ...(input.rankingsEnabled !== undefined && { rankingsEnabled: input.rankingsEnabled }),
      ...(input.seasonsEnabled !== undefined && { seasonsEnabled: input.seasonsEnabled }),
      ...(input.minAttendeesForXp !== undefined && { minAttendeesForXp: input.minAttendeesForXp }),
      ...(input.notifyChannelId !== undefined && { notifyChannelId: input.notifyChannelId }),
      ...(input.notifyLevelUps !== undefined && { notifyLevelUps: input.notifyLevelUps }),
      ...(input.notifyTrophies !== undefined && { notifyTrophies: input.notifyTrophies }),
      ...(input.notifyGoals !== undefined && { notifyGoals: input.notifyGoals }),
      ...(input.notifyMinLevel !== undefined && { notifyMinLevel: input.notifyMinLevel }),
      ...(input.notifyMinRarity !== undefined && { notifyMinRarity: input.notifyMinRarity }),
      ...(input.disabledFeatures !== undefined && { disabledFeatures: input.disabledFeatures }),
      updatedBy: actor.discordId,
    };
    // Première activation : le comptage démarre MAINTENANT (aucune activité passée n'est créditée sans reprise historique explicite).
    const firstEnable = input.enabled === true && !cur?.countingFrom;
    const row = await tx.progressionSettings.upsert({
      where: { id: 1 },
      create: { id: 1, ...data, ...(firstEnable && { countingFrom: now }) },
      update: { ...data, ...(firstEnable && { countingFrom: now }) },
    });
    if (input.notifyChannelId === null)
      await tx.progressionNotice.updateMany({ where: { status: 'PENDING' }, data: { status: 'SKIPPED' } });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'progression.settings_changed',
      actorDiscordId: actor.discordId,
      actorName: actor.name,
      targetType: 'ProgressionSettings',
      targetId: '1',
      details: { fields: Object.keys(input).sort(), enabled: row.enabled },
    });
    return row;
  });
}

// ---------------------------------------------------------------------------------------------------------- bénéficiaires (anti-abus)
/** Aperçu de qui bénéficierait d'une règle ou d'un défi AVANT enregistrement. Les noms ne sont jamais montrés pour une mesure financière. */
export interface BeneficiaryPreview {
  count: number;
  members: string[];
  actorIncluded: boolean;
  financial: boolean;
}
const PREVIEW_NAMES = 12;
async function namesOf(db: Db, ids: string[], actor: ProgressionActor, financial: boolean): Promise<BeneficiaryPreview> {
  const users = ids.length
    ? await db.user.findMany({ where: { id: { in: ids } }, select: { discordId: true, username: true, globalName: true } })
    : [];
  const actorIncluded = users.some((u) => u.discordId === actor.discordId);
  const members = financial
    ? []
    : users
        .map((u) => u.globalName ?? u.username)
        .sort((a, b) => a.localeCompare(b, 'fr'))
        .slice(0, PREVIEW_NAMES);
  return { count: users.length, members, actorIncluded, financial };
}
/** Membres qui atteindraient l'objectif du défi dans la période EN COURS (lecture seule, aucune écriture). */
export async function previewChallengeBeneficiaries(
  prisma: PrismaClient,
  input: ChallengeInput,
  actor: ProgressionActor,
  now: Date = new Date(),
): Promise<BeneficiaryPreview> {
  checkChallenge(input);
  const cfg = await loadConfig(prisma);
  const w = periodWindow(input.period, now, { startsAt: input.startsAt ?? null, endsAt: input.endsAt ?? null });
  const ids: string[] = [];
  for (const id of await allUserIds(prisma)) {
    const raw = await loadUserData(prisma, id, now);
    if (raw && metricValue(raw, input.metric, { from: w.start, to: w.end }, cfg.minAttendeesForXp) >= input.target) ids.push(id);
  }
  return namesOf(prisma, ids, actor, METRICS[input.metric].financial);
}
/** Membres qui ont gagné de l'expérience avec cette règle ces 30 derniers jours (ceux que le changement avantage). */
export async function previewRuleBeneficiaries(
  prisma: PrismaClient,
  key: string,
  actor: ProgressionActor,
  now: Date = new Date(),
): Promise<BeneficiaryPreview> {
  const def = ruleDef(key);
  if (!def) throw new ProgressionError('rule', 'Règle inconnue.', 404);
  const rows = await prisma.xpEvent.groupBy({
    by: ['userId'],
    where: { ruleKey: key, kind: 'AWARD', occurredAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } },
  });
  return namesOf(
    prisma,
    rows.map((r) => r.userId),
    actor,
    def.financial,
  );
}
/** Un acteur qui figure parmi les bénéficiaires doit le confirmer (la décision est journalisée) ; il participe ensuite normalement. */
function requireBeneficiaryAck(preview: BeneficiaryPreview, ack: boolean | undefined, what: string, bigChange: boolean): void {
  if (ack) return;
  if (preview.actorIncluded)
    throw new ProgressionError(
      'beneficiary_conflict',
      `Vous figurez parmi les ${preview.count} bénéficiaires actuels de ${what}${preview.members.length ? ` (par ex. ${preview.members.slice(0, 5).join(', ')})` : ''}. Vous pouvez participer normalement : confirmez pour enregistrer (la décision sera journalisée).`,
      409,
    );
  if (bigChange)
    throw new ProgressionError(
      'beneficiary_conflict',
      `Cette modification est importante et concernerait ${preview.count} membre(s)${preview.members.length ? ` (par ex. ${preview.members.slice(0, 5).join(', ')})` : ''}. Confirmez pour enregistrer.`,
      409,
    );
}

// ---------------------------------------------------------------------------------------------------------- règles d'XP
export interface RuleInput {
  points?: number | null;
  weeklyCap?: number | null;
  enabled?: boolean | null;
}
export async function setRuleOverride(
  prisma: PrismaClient,
  key: string,
  input: RuleInput,
  actor: ProgressionActor,
  opts: { acknowledgeBeneficiaries?: boolean; now?: Date } = {},
) {
  if (!XP_RULE_KEYS.has(key) || VARIABLE_RULES.has(key)) throw new ProgressionError('rule', 'Règle inconnue ou non configurable.', 404);
  const p = input.points;
  if (p !== undefined && p !== null && !(Number.isInteger(p) && p >= 0 && p <= 500))
    throw new ProgressionError('points', 'Points : entier de 0 à 500.');
  const c = input.weeklyCap;
  if (c !== undefined && c !== null && !(Number.isInteger(c) && c >= 0 && c <= 5000))
    throw new ProgressionError('cap', 'Plafond : entier de 0 à 5000.');
  // Anti-abus : une règle plus généreuse (ou réactivée) est prévisualisée ; un administrateur bénéficiaire (ou une hausse au-delà de 2× la valeur d'origine) doit confirmer.
  const def = ruleDef(key);
  const current = await prisma.xpRuleOverride.findUnique({ where: { key } });
  const before = current?.points ?? def?.points ?? 0;
  const raises =
    (p !== undefined && p !== null && p > before) ||
    input.enabled === true ||
    (c !== undefined && (c === null || c > (current?.weeklyCap ?? def?.weeklyCap ?? 0)));
  let preview: BeneficiaryPreview | null = null;
  if (raises) {
    preview = await previewRuleBeneficiaries(prisma, key, actor, opts.now);
    requireBeneficiaryAck(
      preview,
      opts.acknowledgeBeneficiaries,
      'cette règle',
      p !== undefined && p !== null && p > 2 * (def?.points ?? 0) && p > before,
    );
  }
  return prisma.$transaction(async (tx) => {
    const data = {
      ...(input.points !== undefined && { points: input.points }),
      ...(input.weeklyCap !== undefined && { weeklyCap: input.weeklyCap }),
      ...(input.enabled !== undefined && { enabled: input.enabled }),
      updatedBy: actor.discordId,
    };
    const row = await tx.xpRuleOverride.upsert({ where: { key }, create: { key, ...data }, update: data });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'progression.rule_changed',
      actorDiscordId: actor.discordId,
      actorName: actor.name,
      targetType: 'XpRule',
      targetId: key,
      details: {
        fields: Object.keys(input).sort(),
        ...(preview && {
          beneficiaries: preview.count,
          actorIncluded: preview.actorIncluded,
          acknowledged: opts.acknowledgeBeneficiaries === true,
        }),
      },
    });
    return row;
  });
}
export async function resetRule(prisma: PrismaClient, key: string, actor: ProgressionActor): Promise<void> {
  if (!XP_RULE_KEYS.has(key)) throw new ProgressionError('rule', 'Règle inconnue.', 404);
  await prisma.$transaction(async (tx) => {
    await tx.xpRuleOverride.deleteMany({ where: { key } });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'progression.rule_reset',
      actorDiscordId: actor.discordId,
      actorName: actor.name,
      targetType: 'XpRule',
      targetId: key,
    });
  });
}

// ---------------------------------------------------------------------------------------------------------- correction manuelle
export const MANUAL_MAX = 1000;

/** Attribution ou retrait manuel : motif OBLIGATOIRE (5 à 300 caractères), plafonnée, jamais sous zéro, auditée. */
export async function manualAward(
  prisma: PrismaClient,
  input: { userId: string; points: number; reason: string; idempotencyKey?: string },
  actor: ProgressionActor,
  now: Date = new Date(),
) {
  const reason = input.reason.trim();
  if (input.idempotencyKey !== undefined && !/^[A-Za-z0-9_-]{16,64}$/u.test(input.idempotencyKey))
    throw new ProgressionError('idempotency', 'Clé d’idempotence : 16 à 64 caractères (lettres, chiffres, - et _).');
  if (reason.length < 5 || reason.length > 300) throw new ProgressionError('reason', 'Le motif est obligatoire (5 à 300 caractères).');
  if (!Number.isInteger(input.points) || input.points === 0 || Math.abs(input.points) > MANUAL_MAX)
    throw new ProgressionError('points', `Points : entier non nul, au plus ${MANUAL_MAX} en valeur absolue.`);
  return prisma
    .$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`xp:${input.userId}`}))`;
        const user = await tx.user.findUnique({ where: { id: input.userId }, select: { id: true, discordId: true } });
        if (!user) throw new ProgressionError('member', 'Membre introuvable.', 404);
        // Phase 13.3.1 : un administrateur ne peut jamais ajuster sa PROPRE expérience (ni en plus ni en moins) : un autre acteur est requis.
        if (user.discordId === actor.discordId)
          throw new ProgressionError(
            'self',
            'Vous ne pouvez pas modifier votre propre expérience : demandez à un autre administrateur.',
            403,
          );
        // Idempotence : même clé + mêmes données = l'attribution déjà enregistrée (aucun doublon) ; même clé + autres données = 409.
        const sourceRef = input.idempotencyKey
          ? `manual:k:${input.idempotencyKey}`
          : `manual:${now.getTime()}:${Math.random().toString(36).slice(2, 8)}`;
        if (input.idempotencyKey) {
          const prior = await tx.xpEvent.findFirst({ where: { ruleKey: 'manual', sourceRef } });
          if (prior) {
            if (prior.userId !== input.userId || prior.points !== input.points || prior.reason !== reason)
              throw new ProgressionError('idempotency_conflict', 'Cette clé a déjà servi pour une autre attribution.', 409);
            return { ev: prior, replay: true };
          }
        }
        const sum = await tx.xpEvent.aggregate({ where: { userId: input.userId }, _sum: { points: true } });
        const total = sum._sum.points ?? 0;
        if (total + input.points < 0) throw new ProgressionError('negative', 'L’expérience d’un membre ne peut pas devenir négative.');
        const ev = await tx.xpEvent.create({
          data: {
            userId: input.userId,
            ruleKey: 'manual',
            sourceRef,
            points: input.points,
            kind: 'MANUAL',
            occurredAt: now,
            actorDiscordId: actor.discordId,
            reason,
          },
        });
        await tx.progressionProfile.upsert({
          where: { userId: input.userId },
          create: { userId: input.userId, xpTotal: total + input.points },
          update: { xpTotal: total + input.points },
        });
        await writeAudit(tx, {
          category: 'SYSTEM',
          action: 'progression.manual_award',
          actorDiscordId: actor.discordId,
          actorName: actor.name,
          targetType: 'XpEvent',
          targetId: ev.id,
          details: { userId: input.userId, sign: input.points > 0 ? '+' : '-' },
        });
        return { ev, replay: false };
      },
      { timeout: 20_000 },
    )
    .then(async ({ ev, replay }) => {
      if (!replay) await reconcileUser(prisma, input.userId, { now, silent: true, force: true });
      return Object.assign(ev, { replay });
    });
}

/** Annule UNE attribution automatique (erreur constatée). Écriture inverse ; l'attribution n'est plus recréée automatiquement. */
export async function reverseAward(prisma: PrismaClient, eventId: string, reason: string, actor: ProgressionActor, now: Date = new Date()) {
  const r = reason.trim();
  if (r.length < 5 || r.length > 300) throw new ProgressionError('reason', 'Le motif est obligatoire (5 à 300 caractères).');
  const ev = await prisma.xpEvent.findUnique({ where: { id: eventId } });
  if (ev?.kind !== 'AWARD') throw new ProgressionError('event', 'Attribution introuvable.', 404);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`xp:${ev.userId}`}))`;
    const already = await tx.xpEvent.findFirst({ where: { reversesId: ev.id } });
    if (already) throw new ProgressionError('already', 'Cette attribution est déjà annulée.', 409);
    const sum = await tx.xpEvent.aggregate({ where: { userId: ev.userId }, _sum: { points: true } });
    const total = (sum._sum.points ?? 0) - ev.points;
    await tx.xpEvent.create({
      data: {
        userId: ev.userId,
        ruleKey: ev.ruleKey,
        sourceRef: ev.sourceRef,
        points: -ev.points,
        kind: 'REVERSAL',
        reversesId: ev.id,
        occurredAt: now,
        seasonId: ev.seasonId,
        actorDiscordId: actor.discordId,
        reason: r,
      },
    });
    await tx.progressionProfile.upsert({
      where: { userId: ev.userId },
      create: { userId: ev.userId, xpTotal: Math.max(0, total) },
      update: { xpTotal: Math.max(0, total) },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'progression.award_reversed',
      actorDiscordId: actor.discordId,
      actorName: actor.name,
      targetType: 'XpEvent',
      targetId: ev.id,
      details: { ruleKey: ev.ruleKey },
    });
  });
  await reconcileUser(prisma, ev.userId, { now, silent: true, force: true });
}

// ---------------------------------------------------------------------------------------------------------- défis
export async function ensureSystemChallenges(db: Db): Promise<number> {
  let n = 0;
  for (const c of SYSTEM_CHALLENGES) {
    const found = await db.challenge.findUnique({ where: { key: c.key }, select: { id: true } });
    if (found) continue; // jamais d'écrasement d'un défi modifié par l'administration
    await db.challenge.create({
      data: {
        key: c.key,
        title: c.title,
        description: c.description,
        period: c.period,
        metric: c.metric,
        target: c.target,
        rewardXp: c.rewardXp,
        active: c.active,
      },
    });
    n++;
  }
  return n;
}

export interface ChallengeInput {
  title: string;
  description?: string;
  period: ChallengePeriod;
  metric: MetricKey;
  target: number;
  rewardXp: number;
  startsAt?: Date | null;
  endsAt?: Date | null;
  active?: boolean;
}
const CHALLENGE_METRICS = (Object.keys(METRICS) as MetricKey[]).filter((k) => METRICS[k].windowed);
export const CHALLENGE_METRIC_KEYS: readonly MetricKey[] = CHALLENGE_METRICS;

function checkChallenge(i: ChallengeInput): void {
  const t = i.title.trim();
  if (t.length < 3 || t.length > 80) throw new ProgressionError('title', 'Titre : 3 à 80 caractères.');
  if ((i.description ?? '').length > 300) throw new ProgressionError('description', 'Description : 300 caractères au plus.');
  if (!CHALLENGE_PERIODS.includes(i.period)) throw new ProgressionError('period', 'Période inconnue.');
  if (!CHALLENGE_METRICS.includes(i.metric)) throw new ProgressionError('metric', 'Mesure non utilisable pour un défi.');
  if (!Number.isInteger(i.target) || i.target < 1 || i.target > 1000)
    throw new ProgressionError('target', 'Objectif : entier de 1 à 1000.');
  if (!Number.isInteger(i.rewardXp) || i.rewardXp < 0 || i.rewardXp > 500)
    throw new ProgressionError('reward', 'Récompense : 0 à 500 points.');
  if (i.period === 'EVENT' && (!i.startsAt || !i.endsAt || i.endsAt <= i.startsAt))
    throw new ProgressionError('dates', 'Un défi événementiel a une date de début et une date de fin postérieure.');
}
export async function saveChallenge(
  prisma: PrismaClient,
  id: string | null,
  input: ChallengeInput,
  actor: ProgressionActor,
  opts: { acknowledgeBeneficiaries?: boolean; now?: Date } = {},
) {
  checkChallenge(input);
  // Anti-abus : création ou défi rendu plus généreux/réactivé = aperçu des bénéficiaires ; l'administrateur concerné confirme (journalisé) et participe normalement.
  const prior = id ? await prisma.challenge.findUnique({ where: { id } }) : null;
  const favours =
    !prior ||
    ((input.active ?? true) &&
      (!prior.active || input.rewardXp > prior.rewardXp || input.target < prior.target || input.metric !== prior.metric));
  let preview: BeneficiaryPreview | null = null;
  if (favours && input.rewardXp > 0 && (input.active ?? true)) {
    preview = await previewChallengeBeneficiaries(prisma, input, actor, opts.now);
    requireBeneficiaryAck(preview, opts.acknowledgeBeneficiaries, 'ce défi', false);
  }
  return prisma.$transaction(async (tx) => {
    const data = {
      title: input.title.trim(),
      description: (input.description ?? '').trim(),
      period: input.period,
      metric: input.metric,
      target: input.target,
      rewardXp: input.rewardXp,
      startsAt: input.startsAt ?? null,
      endsAt: input.endsAt ?? null,
      active: input.active ?? true,
    };
    let row;
    if (id) {
      if (!(await tx.challenge.findUnique({ where: { id }, select: { id: true } })))
        throw new ProgressionError('challenge', 'Défi introuvable.', 404);
      row = await tx.challenge.update({ where: { id }, data });
    } else row = await tx.challenge.create({ data: { ...data, createdBy: actor.discordId } });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: id ? 'progression.challenge_updated' : 'progression.challenge_created',
      actorDiscordId: actor.discordId,
      actorName: actor.name,
      targetType: 'Challenge',
      targetId: row.id,
      ...(preview && {
        details: {
          beneficiaries: preview.count,
          actorIncluded: preview.actorIncluded,
          acknowledged: opts.acknowledgeBeneficiaries === true,
        },
      }),
    });
    return row;
  });
}

// ---------------------------------------------------------------------------------------------------------- objectifs collectifs
export interface GoalInput {
  title: string;
  description?: string;
  metric: ClanMetricKey;
  target: number;
  stages?: { at: number; label: string }[];
  rewardXp: number;
  startsAt: Date;
  endsAt?: Date | null;
  active?: boolean;
}
function checkGoal(i: GoalInput): { at: number; label: string }[] {
  const t = i.title.trim();
  if (t.length < 3 || t.length > 80) throw new ProgressionError('title', 'Titre : 3 à 80 caractères.');
  if ((i.description ?? '').length > 300) throw new ProgressionError('description', 'Description : 300 caractères au plus.');
  if (!(i.metric in CLAN_METRICS)) throw new ProgressionError('metric', 'Mesure inconnue.');
  if (!Number.isInteger(i.target) || i.target < 1 || i.target > 100000)
    throw new ProgressionError('target', 'Objectif : entier de 1 à 100 000.');
  if (!Number.isInteger(i.rewardXp) || i.rewardXp < 0 || i.rewardXp > 300)
    throw new ProgressionError('reward', 'Récompense : 0 à 300 points.');
  if (i.endsAt && i.endsAt <= i.startsAt) throw new ProgressionError('dates', 'La fin doit suivre le début.');
  const stages = (i.stages ?? []).map((s) => ({ at: s.at, label: s.label.trim().slice(0, 60) }));
  if (stages.length > 8 || stages.some((s) => !Number.isInteger(s.at) || s.at < 1 || s.at >= i.target || !s.label))
    throw new ProgressionError('stages', 'Étapes : 8 au plus, entre 1 et l’objectif exclu, avec un nom.');
  return stages.sort((a, b) => a.at - b.at);
}
export async function saveGoal(prisma: PrismaClient, id: string | null, input: GoalInput, actor: ProgressionActor) {
  const stages = checkGoal(input);
  return prisma.$transaction(async (tx) => {
    const data = {
      title: input.title.trim(),
      description: (input.description ?? '').trim(),
      metric: input.metric,
      target: input.target,
      stages,
      rewardXp: input.rewardXp,
      startsAt: input.startsAt,
      endsAt: input.endsAt ?? null,
      active: input.active ?? true,
    };
    let row;
    if (id) {
      const cur = await tx.collectiveGoal.findUnique({ where: { id } });
      if (!cur) throw new ProgressionError('goal', 'Objectif introuvable.', 404);
      // Un objectif atteint ne se redéfinit plus (l'historique et les récompenses déjà versées restent cohérents).
      if (cur.completedAt && (cur.metric !== data.metric || cur.target !== data.target || cur.rewardXp !== data.rewardXp))
        throw new ProgressionError('completed', 'Un objectif atteint ne peut plus être modifié (créez-en un nouveau).', 409);
      row = await tx.collectiveGoal.update({ where: { id }, data });
    } else row = await tx.collectiveGoal.create({ data: { ...data, createdBy: actor.discordId } });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: id ? 'progression.goal_updated' : 'progression.goal_created',
      actorDiscordId: actor.discordId,
      actorName: actor.name,
      targetType: 'CollectiveGoal',
      targetId: row.id,
      details: { metric: data.metric }, // jamais de montant : les objectifs financiers sont des NOMBRES de contributions
    });
    return row;
  });
}
export async function createGoalFromSuggestion(prisma: PrismaClient, key: string, actor: ProgressionActor, now: Date = new Date()) {
  const s = GOAL_SUGGESTIONS.find((g) => g.key === key);
  if (!s) throw new ProgressionError('goal', 'Suggestion inconnue.', 404);
  if (await prisma.collectiveGoal.findUnique({ where: { key } })) throw new ProgressionError('exists', 'Cet objectif existe déjà.', 409);
  const row = await saveGoal(
    prisma,
    null,
    {
      title: s.title,
      description: s.description,
      metric: s.metric,
      target: s.target,
      stages: s.stages,
      rewardXp: s.rewardXp,
      startsAt: now,
      endsAt: new Date(now.getTime() + s.days * 86_400_000),
      active: true,
    },
    actor,
  );
  await prisma.collectiveGoal.update({ where: { id: row.id }, data: { key } });
  return row;
}

// ---------------------------------------------------------------------------------------------------------- saisons
export async function createSeason(
  prisma: PrismaClient,
  input: { name: string; startsAt?: Date; gameSessionId?: string | null },
  actor: ProgressionActor,
  now: Date = new Date(),
) {
  const name = input.name.trim();
  if (name.length < 3 || name.length > 60) throw new ProgressionError('name', 'Nom : 3 à 60 caractères.');
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('xp:seasons'))`;
    if (await tx.season.findFirst({ where: { status: 'ACTIVE' }, select: { id: true } }))
      throw new ProgressionError('active', 'Une saison est déjà en cours : clôturez-la d’abord.', 409);
    const last = await tx.season.aggregate({ _max: { number: true } });
    const row = await tx.season.create({
      data: {
        number: (last._max.number ?? 0) + 1,
        name,
        startsAt: input.startsAt ?? now,
        status: 'ACTIVE',
        gameSessionId: input.gameSessionId ?? null,
        createdBy: actor.discordId,
      },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'progression.season_created',
      actorDiscordId: actor.discordId,
      actorName: actor.name,
      targetType: 'Season',
      targetId: row.id,
    });
    return row;
  });
}

/** Clôture MANUELLE : fige le classement de la saison. Ne touche ni aux trophées, ni à l'expérience permanente, ni aux finances, ni au Wipe. */
export async function closeSeason(prisma: PrismaClient, seasonId: string, actor: ProgressionActor, now: Date = new Date()) {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('xp:seasons'))`;
      const s = await tx.season.findUnique({ where: { id: seasonId } });
      if (!s) throw new ProgressionError('season', 'Saison introuvable.', 404);
      if (s.status !== 'ACTIVE') throw new ProgressionError('state', 'Seule une saison en cours peut être clôturée.', 409);
      const rows = await tx.xpEvent.groupBy({
        by: ['userId'],
        where: { seasonId },
        _sum: { points: true },
      });
      const ranked = rows
        .map((r) => ({ userId: r.userId, xp: Math.max(0, r._sum.points ?? 0) }))
        .filter((r) => r.xp > 0)
        .sort((a, b) => b.xp - a.xp || a.userId.localeCompare(b.userId));
      const profiles = await tx.progressionProfile.findMany({
        where: { userId: { in: ranked.map((r) => r.userId) } },
        select: { userId: true, xpTotal: true },
      });
      const { levelOf } = await import('./curve');
      const totalOf = new Map(profiles.map((p) => [p.userId, p.xpTotal]));
      let rank = 0;
      let prev = -1;
      let shown = 0;
      const data = ranked.map((r) => {
        shown++;
        if (r.xp !== prev) rank = shown;
        prev = r.xp;
        return { seasonId, userId: r.userId, xp: r.xp, rank, level: levelOf(totalOf.get(r.userId) ?? 0) };
      });
      if (data.length) await tx.seasonResult.createMany({ data });
      await tx.season.update({ where: { id: seasonId }, data: { status: 'CLOSED', closedAt: now, endsAt: now } });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: 'progression.season_closed',
        actorDiscordId: actor.discordId,
        actorName: actor.name,
        targetType: 'Season',
        targetId: seasonId,
        details: { participants: data.length },
      });
      return { participants: data.length };
    },
    { timeout: 30_000 },
  );
}

// ---------------------------------------------------------------------------------------------------------- reprise historique
export interface HistoryPreview {
  from: Date;
  members: number;
  changed: number;
  xpTotal: number;
  trophies: number;
  top: { userId: string; xp: number; level: number }[];
  /** Empreinte de la simulation : l'application la recalcule et refuse (409) si les données ou les réglages ont changé depuis. */
  fingerprint: string;
}
const HISTORY_MAX_BACK_DAYS = 3650;

async function allUserIds(db: Db): Promise<string[]> {
  return (await db.user.findMany({ where: { inGuild: true }, select: { id: true }, orderBy: { id: 'asc' } })).map((u) => u.id);
}

/** Simulation : calcule ce que donnerait la reprise à partir de `from`, sans rien écrire. Déterministe. */
export async function previewHistory(prisma: PrismaClient, from: Date, now: Date = new Date()): Promise<HistoryPreview> {
  checkFrom(from, now);
  let changed = 0;
  let xpTotal = 0;
  let trophies = 0;
  const top: HistoryPreview['top'] = [];
  const ids = await allUserIds(prisma);
  for (const id of ids) {
    const r = await reconcileUser(prisma, id, { now, floorOverride: from, silent: true, force: true, dryRun: true });
    if (!r) continue;
    if (r.xpDelta !== 0) changed++;
    xpTotal += r.xpDelta;
    trophies += r.trophiesAdded.length - r.trophiesRevoked.length;
    top.push({ userId: id, xp: r.xpTotal, level: r.level });
  }
  top.sort((a, b) => b.xp - a.xp || a.userId.localeCompare(b.userId));
  const cfg = await loadConfig(prisma);
  const fingerprint = createHash('sha256')
    .update(
      JSON.stringify({
        from: from.toISOString(),
        countingFrom: cfg.countingFrom?.toISOString() ?? null,
        log: cfg.historyLog.map((h) => `${h.batchId}:${h.undone ? 1 : 0}:${h.completedAt ?? ''}`),
        members: ids.length,
        changed,
        xpTotal,
        trophies,
        top,
      }),
    )
    .digest('hex');
  return { from, members: ids.length, changed, xpTotal, trophies, top: top.slice(0, 10), fingerprint };
}
function checkFrom(from: Date, now: Date): void {
  if (Number.isNaN(from.getTime()) || from > now) throw new ProgressionError('from', 'La date de départ doit être dans le passé.');
  if (now.getTime() - from.getTime() > HISTORY_MAX_BACK_DAYS * 86_400_000) throw new ProgressionError('from', 'Date trop ancienne.');
}

/** Applique une reprise : recule `countingFrom` puis réconcilie tous les membres, SANS annonce. Réversible par `revertHistory`. */
export async function applyHistory(
  prisma: PrismaClient,
  from: Date,
  actor: ProgressionActor,
  expectedFingerprint: string,
  now: Date = new Date(),
) {
  checkFrom(from, now);
  if (!/^[0-9a-f]{64}$/u.test(expectedFingerprint))
    throw new ProgressionError('simulation', 'Lancez d’abord la simulation : l’application exige son empreinte.', 422);
  const cfg = await loadConfig(prisma);
  if (cfg.historyLog.some((h) => !h.undone && !h.completedAt))
    throw new ProgressionError('pending', 'Une reprise est déjà en cours ou interrompue : reprenez-la ou annulez-la d’abord.', 409);
  // Simulation obligatoire : l'état doit être identique à celui qui a été simulé (données, réglages, reprises).
  const check = await previewHistory(prisma, from, now);
  if (check.fingerprint !== expectedFingerprint)
    throw new ProgressionError('stale', 'Les données ou les réglages ont changé depuis la simulation : relancez-la.', 409);
  if (cfg.countingFrom && from >= cfg.countingFrom)
    throw new ProgressionError('from', 'La reprise doit remonter avant le début actuel du comptage.', 409);
  const batchId = `hist-${now.getTime().toString(36)}`;
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('xp:settings'))`;
    const cur = await loadConfig(tx);
    // Contrôles refaits SOUS le verrou : deux applications simultanées ne peuvent pas s'enchaîner.
    if (cur.historyLog.some((h) => !h.undone && !h.completedAt))
      throw new ProgressionError('pending', 'Une reprise est déjà en cours ou interrompue : reprenez-la ou annulez-la d’abord.', 409);
    if (cur.countingFrom && from >= cur.countingFrom)
      throw new ProgressionError('from', 'La reprise doit remonter avant le début actuel du comptage.', 409);
    const entry: HistoryEntry = {
      batchId,
      from: from.toISOString(),
      previousFrom: cur.countingFrom?.toISOString() ?? null,
      at: now.toISOString(),
      by: actor.discordId,
    };
    await tx.progressionSettings.upsert({
      where: { id: 1 },
      create: { id: 1, countingFrom: from, historyLog: [entry] as never },
      update: { countingFrom: from, historyLog: [...cur.historyLog, entry] as never, updatedBy: actor.discordId },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'progression.history_applied',
      actorDiscordId: actor.discordId,
      actorName: actor.name,
      targetType: 'ProgressionSettings',
      targetId: batchId,
    });
  });
  return finishHistory(prisma, batchId, now);
}

/**
 * Réconcilie tous les membres par PETITS LOTS (une transaction par membre, idempotente) puis marque la reprise terminée. Interrompue
 * (arrêt du service, erreur), elle reste « en cours » : `resumeHistory` la reprend sans doublon, `revertHistory` l'annule par compensation.
 */
async function finishHistory(prisma: PrismaClient, batchId: string, now: Date) {
  let n = 0;
  for (const id of await allUserIds(prisma)) {
    if (await reconcileUser(prisma, id, { now, silent: true, force: true, batchId })) n++;
  }
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('xp:settings'))`;
    const cur = await loadConfig(tx);
    const log = cur.historyLog.map((h) => (h.batchId === batchId && !h.completedAt ? { ...h, completedAt: now.toISOString() } : h));
    await tx.progressionSettings.update({ where: { id: 1 }, data: { historyLog: log as never } });
  });
  return { batchId, members: n };
}

/** Reprend une reprise historique interrompue (même lot, mêmes règles, aucune annonce, aucun doublon). */
export async function resumeHistory(prisma: PrismaClient, batchId: string, actor: ProgressionActor, now: Date = new Date()) {
  const cfg = await loadConfig(prisma);
  const entry = cfg.historyLog.find((h) => h.batchId === batchId);
  if (!entry) throw new ProgressionError('batch', 'Reprise introuvable.', 404);
  if (entry.undone) throw new ProgressionError('undone', 'Reprise déjà annulée.', 409);
  if (entry.completedAt) throw new ProgressionError('done', 'Cette reprise est déjà terminée.', 409);
  await writeAudit(prisma, {
    category: 'SYSTEM',
    action: 'progression.history_resumed',
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    targetType: 'ProgressionSettings',
    targetId: batchId,
  });
  return finishHistory(prisma, batchId, now);
}

/** Annule la dernière reprise : restaure le début de comptage précédent ; les attributions devenues sans source sont inversées. */
export async function revertHistory(prisma: PrismaClient, batchId: string, actor: ProgressionActor, now: Date = new Date()) {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('xp:settings'))`;
    const cur = await loadConfig(tx);
    const idx = cur.historyLog.findIndex((h) => h.batchId === batchId);
    const entry = cur.historyLog[idx];
    if (!entry) throw new ProgressionError('batch', 'Reprise introuvable.', 404);
    if (entry.undone) throw new ProgressionError('undone', 'Reprise déjà annulée.', 409);
    const lastActive = [...cur.historyLog].reverse().find((h) => !h.undone);
    if (lastActive?.batchId !== batchId) throw new ProgressionError('order', 'Seule la dernière reprise peut être annulée.', 409);
    const log = cur.historyLog.map((h) => (h.batchId === batchId ? { ...h, undone: true } : h));
    await tx.progressionSettings.update({
      where: { id: 1 },
      data: {
        countingFrom: entry.previousFrom ? new Date(entry.previousFrom) : null,
        historyLog: log as never,
        updatedBy: actor.discordId,
      },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'progression.history_reverted',
      actorDiscordId: actor.discordId,
      actorName: actor.name,
      targetType: 'ProgressionSettings',
      targetId: batchId,
    });
  });
  // Compensation : toute attribution créée par cette reprise est inversée (y compris l'Académie, normalement acquise).
  const awards = await prisma.xpEvent.findMany({ where: { batchId, kind: 'AWARD' } });
  const reversed = new Set(
    (await prisma.xpEvent.findMany({ where: { reversesId: { in: awards.map((a) => a.id) } }, select: { reversesId: true } })).map(
      (r) => r.reversesId,
    ),
  );
  for (const a of awards) {
    if (reversed.has(a.id)) continue;
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`xp:${a.userId}`}))`;
      await tx.xpEvent.create({
        data: {
          userId: a.userId,
          ruleKey: a.ruleKey,
          sourceRef: a.sourceRef,
          points: -a.points,
          kind: 'REVERSAL',
          reversesId: a.id,
          occurredAt: now,
          seasonId: a.seasonId,
          batchId,
          reason: 'Reprise historique annulée',
        },
      });
    });
  }
  let n = 0;
  for (const id of await allUserIds(prisma)) {
    if (await reconcileUser(prisma, id, { now, silent: true, force: true })) n++;
  }
  return { members: n };
}

// ---------------------------------------------------------------------------------------------------------- notifications en échec
export const NOTICE_MAX_RETRIES = 3;
export const NOTICE_FAILURE_LABEL: Record<string, string> = {
  channel_refused: 'Le salon a refusé le message (supprimé ou droits du bot retirés). Corrigez le salon puis relancez.',
  attempts_exhausted: 'Plusieurs tentatives ont échoué ou ont été interrompues. Relancez l’envoi quand Discord est de nouveau joignable.',
};
/** Reprise manuelle d'une notification en échec définitif : au plus 3 fois, salon requis, audit. Le repère « Progression n° » évite tout doublon. */
export async function retryNotice(prisma: PrismaClient, id: string, actor: ProgressionActor) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`notice:${id}`}))`;
    const n = await tx.progressionNotice.findUnique({ where: { id } });
    if (!n) throw new ProgressionError('notice', 'Notification introuvable.', 404);
    if (n.status !== 'ERROR') throw new ProgressionError('state', 'Seule une notification en échec peut être relancée.', 409);
    if (n.retries >= NOTICE_MAX_RETRIES)
      throw new ProgressionError('retries', `Déjà relancée ${NOTICE_MAX_RETRIES} fois : consultez le salon et les droits du bot.`, 409);
    const cfg = await loadConfig(tx);
    if (!cfg.notifyChannelId) throw new ProgressionError('channel', 'Aucun salon de notification n’est configuré.', 409);
    // attempts = 1 : au prochain envoi, le salon est relu pour retrouver un message déjà publié (aucun doublon).
    await tx.progressionNotice.update({
      where: { id },
      data: { status: 'PENDING', attempts: 1, failureReason: null, failedAt: null, retries: { increment: 1 } },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'progression.notice_retried',
      actorDiscordId: actor.discordId,
      actorName: actor.name,
      targetType: 'ProgressionNotice',
      targetId: id,
      details: { retries: n.retries + 1 },
    });
    return { ok: true };
  });
}
