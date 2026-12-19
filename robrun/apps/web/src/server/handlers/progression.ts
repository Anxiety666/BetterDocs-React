import 'server-only';
import {
  CHALLENGE_PERIODS,
  GOAL_SUGGESTIONS,
  RARITIES,
  checkPublishTarget,
  identity as idy,
  loadChannelContext,
  progression as pg,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse, type AuthContext } from '../guard';
import { CARD_PERMISSIONS, cardsOf } from './cards';
import { readJson } from './http';

/**
 * EL ZOBIUM PROGRESSION (phase 13.3). Aucune permission nouvelle :
 *  - sa propre progression : `profile.view` (tout membre connecté) ;
 *  - la fiche d'un AUTRE membre : `members.view` ET choix du membre (visibilité « Clan ») ;
 *  - les classements : `profile.view`, seuls les membres ayant choisi « Clan » y figurent ;
 *  - administration : `settings.view` (lecture), `settings.manage` (écriture, vérification EN DIRECT).
 * Le droit de consulter les finances (`contributions.view`) ne change que ce qui est montré : jamais de montant, jamais de donnée financière indirecte sans lui.
 */
const OWN = ['profile.view'] as const;
const read = { name: 'progression-read', limit: 120, windowMs: 60_000 } as const;
const write = { name: 'progression-write', limit: 40, windowMs: 60_000 } as const;
const adminRead = { name: 'progression-admin-read', limit: 60, windowMs: 60_000 } as const;
const adminWrite = { name: 'progression-admin-write', limit: 30, windowMs: 60_000 } as const;
const ID = /^[a-z0-9]{20,32}$/u;
const KEY = /^[a-z0-9][a-z0-9._:-]{0,60}$/u;

const viewerOf = (c: AuthContext): pg.Viewer => ({ userId: c.user.id, canFinance: c.permissions.has('contributions.view') });
const actorOf = (c: AuthContext) => ({ discordId: c.user.discordId, name: c.user.globalName ?? c.user.username });

/** Erreur métier de la progression → réponse HTTP claire (jamais d'exception brute vers le client). */
function failure(e: unknown): Response {
  if (e instanceof pg.ProgressionError) return apiError(e.status, e.code, e.message);
  throw e;
}
async function run<T>(f: () => Promise<T>): Promise<Response> {
  try {
    return jsonResponse(await f());
  } catch (e) {
    return failure(e);
  }
}

// ------------------------------------------------------------------------------------------------------ membre
export async function handleProgressionOverview(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, consider: ['contributions.view'], userLimit: read });
  if (!g.ok) return g.response;
  return run(() => pg.getOverview(deps.prisma, viewerOf(g.ctx), deps.now()));
}
export async function handleProgressionTrophies(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, consider: ['contributions.view'], userLimit: read });
  if (!g.ok) return g.response;
  return run(() => pg.getTrophies(deps.prisma, viewerOf(g.ctx), deps.now()));
}
export async function handleProgressionTitles(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, consider: ['contributions.view'], userLimit: read });
  if (!g.ok) return g.response;
  return run(async () => ({ titles: await pg.getTitles(deps.prisma, viewerOf(g.ctx), deps.now()) }));
}
export async function handleProgressionHistory(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, consider: ['contributions.view'], userLimit: read });
  if (!g.ok) return g.response;
  return run(async () => ({ items: await pg.getHistory(deps.prisma, viewerOf(g.ctx)) }));
}
export async function handleProgressionClan(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, consider: CARD_PERMISSIONS, userLimit: read });
  if (!g.ok) return g.response;
  return run(async () => {
    const o = await pg.getClanOverview(deps.prisma, viewerOf(g.ctx), deps.now());
    const cards = await cardsOf(
      deps,
      g.ctx,
      o.goals.flatMap((x) => x.helpers ?? []),
    );
    // Seuls les membres dont l'identité est visible pour ce lecteur restent dans la liste des membres récompensés.
    for (const goal of o.goals) if (goal.helpers) goal.helpers = goal.helpers.filter((id) => cards[id]).slice(0, 12);
    return { ...o, cards };
  });
}
export async function handleProgressionSeasons(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, consider: CARD_PERMISSIONS, userLimit: read });
  if (!g.ok) return g.response;
  return run(async () => {
    const o = await pg.getSeasons(deps.prisma, viewerOf(g.ctx));
    const cards = await cardsOf(
      deps,
      g.ctx,
      o.seasons.flatMap((x) => x.podium.map((p) => p.userId)),
    );
    return { ...o, cards };
  });
}
export async function handleProgressionLeaderboard(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, consider: CARD_PERMISSIONS, userLimit: read });
  if (!g.ok) return g.response;
  const board = new URL(req.url).searchParams.get('board') ?? 'xp';
  if (!(pg.BOARDS as readonly string[]).includes(board)) return apiError(400, 'requete_invalide', 'Classement inconnu.');
  // Opportuniste et limité (verrou + intervalle minimal) : garde les classements à jour sans service permanent.
  // Une lecture n'attend jamais plus de 1,5 s : au-delà, la synchronisation continue en arrière-plan (verrou, temps borné).
  const sync = pg
    .syncGlobal(deps.prisma, deps.now(), { limit: 60, budgetMs: 8_000 })
    .catch((error) => deps.logger.warn('Synchronisation de la progression', { error }));
  await Promise.race([sync, new Promise<void>((resolve) => setTimeout(resolve, 1_500).unref())]);
  return run(async () => {
    const result = await pg.getLeaderboard(deps.prisma, viewerOf(g.ctx), board as pg.Board, deps.now());
    return {
      ...result,
      cards: await cardsOf(
        deps,
        g.ctx,
        result.rows.map((r) => r.userId),
      ),
    };
  });
}
export async function handleProgressionMember(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: [...OWN, 'members.view'], consider: ['contributions.view'], userLimit: read });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(404, 'introuvable', 'Membre introuvable.');
  const card = await pg.getPlayerCard(deps.prisma, viewerOf(g.ctx), id, deps.now());
  // Membre privé, inexistant ou fonction désactivée : même réponse (on ne révèle pas l'existence du compte).
  if (!card) return apiError(404, 'introuvable', 'Progression non disponible.');
  // Identité : mêmes règles de visibilité que la fiche (déjà contrôlées ci-dessus), même règle financière.
  const appearance = (await idy.appearancesFor(deps.prisma, viewerOf(g.ctx), [id], { includeBio: true })).get(id) ?? null;
  return jsonResponse({ ...card, appearance });
}

const titleSchema = z.object({ key: z.string().regex(KEY).nullable() }).strict();
export async function handleProgressionEquipTitle(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, consider: ['contributions.view'], mutate: true, userLimit: write });
  if (!g.ok) return g.response;
  const body = await readJson(req, titleSchema, 512);
  if (!body.ok) return body.response;
  const { key: titleKey } = body.data;
  return run(async () => {
    if (titleKey && (await idy.isCosmeticDisabled(deps.prisma, `title:${titleKey}`)))
      throw new pg.ProgressionError('locked', 'Cet élément n’est pas débloqué.', 403);
    await pg.equipTitle(deps.prisma, viewerOf(g.ctx), titleKey, deps.now());
    return { ok: true };
  });
}
const showcaseSchema = z.object({ keys: z.array(z.string().regex(KEY)).max(6) }).strict();
export async function handleProgressionShowcase(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, consider: ['contributions.view'], mutate: true, userLimit: write });
  if (!g.ok) return g.response;
  const body = await readJson(req, showcaseSchema, 1024);
  if (!body.ok) return body.response;
  return run(async () => {
    await pg.setShowcase(deps.prisma, viewerOf(g.ctx), body.data.keys);
    return { ok: true };
  });
}
const visibilitySchema = z.object({ visibility: z.enum(['PRIVATE', 'CLAN']) }).strict();
export async function handleProgressionVisibility(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, mutate: true, userLimit: write });
  if (!g.ok) return g.response;
  const body = await readJson(req, visibilitySchema, 256);
  if (!body.ok) return body.response;
  return run(async () => {
    await pg.setVisibility(deps.prisma, g.ctx.user.id, body.data.visibility);
    return { ok: true };
  });
}
export async function handleProgressionSeen(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, mutate: true, userLimit: write });
  if (!g.ok) return g.response;
  return run(async () => {
    await pg.markLevelSeen(deps.prisma, g.ctx.user.id);
    return { ok: true };
  });
}

// ------------------------------------------------------------------------------------------------------ administration
export async function handleAdminProgression(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['settings.view'], consider: ['contributions.view'], userLimit: adminRead });
  if (!g.ok) return g.response;
  const viewer = { canFinance: g.ctx.permissions.has('contributions.view') };
  return run(async () => ({
    ...(await pg.adminOverview(deps.prisma, deps.now(), viewer)),
    awards: await pg.recentAwards(deps.prisma, 40, viewer),
    abuse: await pg.detectAbuse(deps.prisma, deps.now(), viewer),
    metrics: pg.CHALLENGE_METRIC_KEYS.map((k) => ({ key: k })),
    suggestions: GOAL_SUGGESTIONS.map((s) => ({ key: s.key, title: s.title, description: s.description })),
  }));
}

const settingsSchema = z
  .object({
    enabled: z.boolean().optional(),
    rankingsEnabled: z.boolean().optional(),
    seasonsEnabled: z.boolean().optional(),
    minAttendeesForXp: z.number().int().optional(),
    notifyChannelId: z
      .string()
      .regex(/^[0-9]{15,25}$/u)
      .nullable()
      .optional(),
    notifyLevelUps: z.boolean().optional(),
    notifyTrophies: z.boolean().optional(),
    notifyGoals: z.boolean().optional(),
    notifyMinLevel: z.number().int().optional(),
    notifyMinRarity: z.enum(RARITIES).optional(),
    disabledFeatures: z.array(z.string().max(20)).max(8).optional(),
  })
  .strict();
const SENSITIVE = { required: ['settings.manage'], mutate: true, fresh: true, userLimit: adminWrite } as const;

export async function handleAdminProgressionSettings(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, SENSITIVE);
  if (!g.ok) return g.response;
  const body = await readJson(req, settingsSchema, 4096);
  if (!body.ok) return body.response;
  return run(async () => {
    // Phase 13.3.1 : le salon est contrôlé EN DIRECT (existant, bot autorisé à y publier) AVANT d'être enregistré.
    if (body.data.notifyChannelId) {
      let check;
      try {
        check = checkPublishTarget(await loadChannelContext(deps.discord, deps.config.guildId), body.data.notifyChannelId, {
          targetRoleIds: [],
          mentionRoleId: null,
        });
      } catch {
        throw new pg.ProgressionError('discord', 'Discord est injoignable : le salon n’a pas pu être vérifié, réessayez.', 503);
      }
      if (!check.ok)
        throw new pg.ProgressionError(
          'channel',
          check.code === 'channel_not_found'
            ? 'Ce salon n’existe pas sur le serveur.'
            : 'Le bot ne peut pas publier dans ce salon (droits manquants : voir/envoyer des messages, intégrer des liens).',
        );
    }
    await pg.saveSettings(deps.prisma, body.data, actorOf(g.ctx), deps.now());
    return { ok: true };
  });
}

const ruleSchema = z
  .object({
    points: z.number().int().nullable().optional(),
    weeklyCap: z.number().int().nullable().optional(),
    enabled: z.boolean().nullable().optional(),
    acknowledgeBeneficiaries: z.boolean().optional(),
  })
  .strict();
export async function handleAdminProgressionRule(deps: Deps, req: Request, key: string): Promise<Response> {
  const g = await guardApi(deps, req, SENSITIVE);
  if (!g.ok) return g.response;
  if (!KEY.test(key)) return apiError(404, 'introuvable', 'Règle inconnue.');
  if (req.method === 'DELETE')
    return run(async () => {
      await pg.resetRule(deps.prisma, key, actorOf(g.ctx));
      return { ok: true };
    });
  const body = await readJson(req, ruleSchema, 512);
  if (!body.ok) return body.response;
  return run(async () => {
    const { acknowledgeBeneficiaries, ...input } = body.data;
    await pg.setRuleOverride(deps.prisma, key, input, actorOf(g.ctx), {
      acknowledgeBeneficiaries: acknowledgeBeneficiaries === true,
      now: deps.now(),
    });
    return { ok: true };
  });
}

const manualSchema = z
  .object({
    userId: z.string().regex(ID),
    points: z.number().int(),
    reason: z.string().max(400),
    idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/u),
  })
  .strict();
export async function handleAdminProgressionManual(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, SENSITIVE);
  if (!g.ok) return g.response;
  const body = await readJson(req, manualSchema, 1024);
  if (!body.ok) return body.response;
  return run(async () => {
    const ev = await pg.manualAward(deps.prisma, body.data, actorOf(g.ctx), deps.now());
    return { ok: true, replay: ev.replay };
  });
}
export async function handleAdminProgressionNoticeRetry(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, SENSITIVE);
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(404, 'introuvable', 'Notification introuvable.');
  return run(() => pg.retryNotice(deps.prisma, id, actorOf(g.ctx)));
}
const reverseSchema = z.object({ reason: z.string().max(400) }).strict();
export async function handleAdminProgressionReverse(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, SENSITIVE);
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(404, 'introuvable', 'Attribution introuvable.');
  const body = await readJson(req, reverseSchema, 1024);
  if (!body.ok) return body.response;
  return run(async () => {
    await pg.reverseAward(deps.prisma, id, body.data.reason, actorOf(g.ctx), deps.now());
    return { ok: true };
  });
}

const dateOpt = z.string().datetime().nullable().optional();
const challengeSchema = z
  .object({
    title: z.string().max(100),
    description: z.string().max(400).optional(),
    period: z.enum(CHALLENGE_PERIODS),
    metric: z.string().max(40),
    target: z.number().int(),
    rewardXp: z.number().int(),
    startsAt: dateOpt,
    endsAt: dateOpt,
    active: z.boolean().optional(),
    acknowledgeBeneficiaries: z.boolean().optional(),
  })
  .strict();
export async function handleAdminProgressionChallenge(deps: Deps, req: Request, id: string | null): Promise<Response> {
  const g = await guardApi(deps, req, SENSITIVE);
  if (!g.ok) return g.response;
  if (id !== null && !ID.test(id)) return apiError(404, 'introuvable', 'Défi introuvable.');
  const body = await readJson(req, challengeSchema, 4096);
  if (!body.ok) return body.response;
  const d = body.data;
  return run(async () =>
    pg.saveChallenge(
      deps.prisma,
      id,
      {
        title: d.title,
        ...(d.description !== undefined && { description: d.description }),
        period: d.period,
        metric: d.metric as pg.ChallengeInput['metric'],
        target: d.target,
        rewardXp: d.rewardXp,
        startsAt: d.startsAt ? new Date(d.startsAt) : null,
        endsAt: d.endsAt ? new Date(d.endsAt) : null,
        ...(d.active !== undefined && { active: d.active }),
      },
      actorOf(g.ctx),
      { acknowledgeBeneficiaries: d.acknowledgeBeneficiaries === true, now: deps.now() },
    ),
  );
}

const goalSchema = z
  .object({
    suggestion: z.string().regex(KEY).optional(),
    title: z.string().max(100).optional(),
    description: z.string().max(400).optional(),
    metric: z.string().max(40).optional(),
    target: z.number().int().optional(),
    rewardXp: z.number().int().optional(),
    stages: z
      .array(z.object({ at: z.number().int(), label: z.string().max(80) }).strict())
      .max(8)
      .optional(),
    startsAt: z.string().datetime().optional(),
    endsAt: dateOpt,
    active: z.boolean().optional(),
  })
  .strict();
export async function handleAdminProgressionGoal(deps: Deps, req: Request, id: string | null): Promise<Response> {
  const g = await guardApi(deps, req, SENSITIVE);
  if (!g.ok) return g.response;
  if (id !== null && !ID.test(id)) return apiError(404, 'introuvable', 'Objectif introuvable.');
  const body = await readJson(req, goalSchema, 4096);
  if (!body.ok) return body.response;
  const d = body.data;
  if (d.suggestion && id === null) return run(() => pg.createGoalFromSuggestion(deps.prisma, d.suggestion!, actorOf(g.ctx), deps.now()));
  if (d.title === undefined || d.metric === undefined || d.target === undefined || d.rewardXp === undefined)
    return apiError(400, 'requete_invalide', 'Titre, mesure, objectif et récompense sont obligatoires.');
  return run(() =>
    pg.saveGoal(
      deps.prisma,
      id,
      {
        title: d.title!,
        ...(d.description !== undefined && { description: d.description }),
        metric: d.metric as pg.GoalInput['metric'],
        target: d.target!,
        rewardXp: d.rewardXp!,
        ...(d.stages && { stages: d.stages }),
        startsAt: d.startsAt ? new Date(d.startsAt) : deps.now(),
        endsAt: d.endsAt ? new Date(d.endsAt) : null,
        ...(d.active !== undefined && { active: d.active }),
      },
      actorOf(g.ctx),
    ),
  );
}

const seasonSchema = z.object({ name: z.string().max(80) }).strict();
export async function handleAdminProgressionSeasonCreate(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, SENSITIVE);
  if (!g.ok) return g.response;
  const body = await readJson(req, seasonSchema, 512);
  if (!body.ok) return body.response;
  return run(() => pg.createSeason(deps.prisma, { name: body.data.name }, actorOf(g.ctx), deps.now()));
}
const closeSchema = z.object({ confirm: z.literal(true) }).strict();
export async function handleAdminProgressionSeasonClose(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, SENSITIVE);
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(404, 'introuvable', 'Saison introuvable.');
  const body = await readJson(req, closeSchema, 256);
  if (!body.ok) return body.response;
  return run(() => pg.closeSeason(deps.prisma, id, actorOf(g.ctx), deps.now()));
}

const historySchema = z.union([
  z.object({ from: z.string().datetime(), apply: z.literal(false) }).strict(),
  z.object({ from: z.string().datetime(), apply: z.literal(true), fingerprint: z.string().regex(/^[0-9a-f]{64}$/u) }).strict(),
  z.object({ resume: z.string().regex(/^hist-[a-z0-9]{6,12}$/u) }).strict(),
]);
export async function handleAdminProgressionHistory(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { ...SENSITIVE, consider: ['contributions.view'] });
  if (!g.ok) return g.response;
  const body = await readJson(req, historySchema, 512);
  if (!body.ok) return body.response;
  const d = body.data;
  if ('resume' in d) return run<unknown>(() => pg.resumeHistory(deps.prisma, d.resume, actorOf(g.ctx), deps.now()));
  const from = new Date(d.from);
  const canFinance = g.ctx.permissions.has('contributions.view');
  return run<unknown>(async () => {
    if (d.apply) return pg.applyHistory(deps.prisma, from, actorOf(g.ctx), d.fingerprint, deps.now());
    const preview = await pg.previewHistory(deps.prisma, from, deps.now());
    // Sans droit sur les finances, le détail par membre (expérience complète) n'est pas montré ; l'empreinte reste calculée sur les données complètes.
    return canFinance ? preview : { ...preview, top: [] };
  });
}
export async function handleAdminProgressionHistoryRevert(deps: Deps, req: Request, batchId: string): Promise<Response> {
  const g = await guardApi(deps, req, SENSITIVE);
  if (!g.ok) return g.response;
  if (!/^hist-[a-z0-9]{6,12}$/u.test(batchId)) return apiError(404, 'introuvable', 'Reprise introuvable.');
  return run(() => pg.revertHistory(deps.prisma, batchId, actorOf(g.ctx), deps.now()));
}
export async function handleAdminProgressionResync(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, SENSITIVE);
  if (!g.ok) return g.response;
  return run(() => pg.adminResync(deps.prisma, actorOf(g.ctx), deps.now()));
}

export const handleAdminProgressionChallengeNew = (deps: Deps, req: Request): Promise<Response> =>
  handleAdminProgressionChallenge(deps, req, null);
export const handleAdminProgressionGoalNew = (deps: Deps, req: Request): Promise<Response> => handleAdminProgressionGoal(deps, req, null);
