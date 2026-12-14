import { type Prisma, type Db, type PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { MODULES } from './content';
import { gradeQuiz, nextModule, searchModules, validateModule, type ModuleInput, type QuizResult } from './pure';
import { TRACKS } from './tracks';
import {
  ACADEMY_LEVELS,
  ACADEMY_LEVEL_LABELS,
  TRACK_IDS,
  type AcademyLevel,
  type ModuleDef,
  type QuizQuestion,
  type TrackGuide,
  type TrackId,
} from './types';

/** Accès base de ZOBIUM ACADEMY. Les droits sont vérifiés par l'appelant (`wiki.view` lire, `wiki.edit` brouillons et relecture, `wiki.manage` publier). */

export interface ModuleDto {
  slug: string;
  trackId: TrackId;
  position: number;
  title: string;
  summary: string;
  objectives: string[];
  body: string;
  tips: string[];
  checklist: string[];
  quiz: QuizQuestion[];
  readingSlugs: string[];
  minutes: number;
  status: string;
  origin: string;
  version: number;
}

const asQuiz = (v: unknown): QuizQuestion[] => (Array.isArray(v) ? (v as QuizQuestion[]) : []);
const toDto = (r: {
  slug: string;
  trackId: string;
  position: number;
  title: string;
  summary: string;
  objectives: string[];
  body: string;
  tips: string[];
  checklist: string[];
  quiz: Prisma.JsonValue;
  readingSlugs: string[];
  minutes: number;
  status: string;
  origin: string;
  version: number;
}): ModuleDto => ({ ...r, trackId: r.trackId as TrackId, quiz: asQuiz(r.quiz) });

const sameContent = (a: ModuleDto, b: ModuleDef): boolean =>
  JSON.stringify([
    a.trackId,
    a.position,
    a.title,
    a.summary,
    a.objectives,
    a.body,
    a.tips,
    a.checklist,
    a.quiz,
    a.readingSlugs,
    a.minutes,
  ]) ===
  JSON.stringify([b.trackId, b.position, b.title, b.summary, b.objectives, b.body, b.tips, b.checklist, b.quiz, b.readingSlugs, b.minutes]);

/**
 * Installe ou met à jour les modules LIVRÉS. Un module corrigé ou créé par le staff (origine EDITED / STAFF) n'est jamais réécrit.
 * Idempotent ; ne publie que les modules livrés (relus et recoupés), jamais un brouillon du staff.
 */
export async function ensureAcademy(prisma: PrismaClient): Promise<{ created: number; updated: number; kept: number }> {
  const out = { created: 0, updated: 0, kept: 0 };
  const rows = await prisma.academyModule.findMany();
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  for (const def of MODULES) {
    const row = bySlug.get(def.slug);
    const data = {
      trackId: def.trackId,
      position: def.position,
      title: def.title,
      summary: def.summary,
      objectives: def.objectives,
      body: def.body,
      tips: def.tips,
      checklist: def.checklist,
      quiz: def.quiz as unknown as Prisma.InputJsonValue,
      readingSlugs: def.readingSlugs,
      minutes: def.minutes,
    };
    if (!row) {
      await prisma.academyModule.create({ data: { slug: def.slug, ...data, status: 'PUBLISHED', origin: 'BUILTIN' } });
      out.created++;
    } else if (row.origin !== 'BUILTIN') out.kept++;
    else if (!sameContent(toDto(row), def)) {
      await prisma.academyModule.update({ where: { slug: def.slug }, data: { ...data, version: { increment: 1 } } });
      out.updated++;
    } else out.kept++;
  }
  return out;
}

async function publishedModules(db: Db): Promise<ModuleDto[]> {
  const rows = await db.academyModule.findMany({ where: { status: 'PUBLISHED' }, orderBy: [{ trackId: 'asc' }, { position: 'asc' }] });
  return rows.map(toDto);
}

/** Installe les modules livrés quand la table est vide (premier déploiement) ; sinon ne fait rien (une lecture). */
export async function ensureAcademyIfEmpty(prisma: PrismaClient): Promise<void> {
  if ((await prisma.academyModule.count()) === 0) await ensureAcademy(prisma);
}

export interface TrackView {
  id: TrackId;
  level: AcademyLevel;
  title: string;
  promise: string;
  audience: string;
  guide: TrackGuide;
  modules: {
    slug: string;
    title: string;
    summary: string;
    minutes: number;
    position: number;
    done: boolean;
    bestScore: number | null;
    bestMax: number | null;
    favorite: boolean;
  }[];
  done: number;
}

export interface AcademyOverview {
  tracks: TrackView[];
  next: { slug: string; title: string } | null;
  totalMinutes: number;
}

/** Vue d'ensemble. `userId` absent ou progression non enregistrée : tout apparaît « à faire », rien n'est suivi. */
export async function academyOverview(db: Db, userId: string | null): Promise<AcademyOverview> {
  const mods = await publishedModules(db);
  const [progress, favs] = userId
    ? await Promise.all([
        db.academyProgress.findMany({ where: { userId } }),
        db.academyFavorite.findMany({ where: { userId, kind: 'MODULE' }, select: { ref: true } }),
      ])
    : [[], []];
  const pm = new Map(progress.map((p) => [p.moduleSlug, p]));
  const fav = new Set(favs.map((f) => f.ref));
  const tracks: TrackView[] = TRACKS.map((t) => {
    const own = mods.filter((m) => m.trackId === t.id);
    const modules = own.map((m) => ({
      slug: m.slug,
      title: m.title,
      summary: m.summary,
      minutes: m.minutes,
      position: m.position,
      done: pm.has(m.slug),
      bestScore: pm.get(m.slug)?.bestScore ?? null,
      bestMax: pm.get(m.slug)?.bestMax ?? null,
      favorite: fav.has(m.slug),
    }));
    return { ...t, modules, done: modules.filter((m) => m.done).length };
  });
  const nxt = userId ? nextModule(mods, new Set(pm.keys())) : null;
  return { tracks, next: nxt ? { slug: nxt.slug, title: nxt.title } : null, totalMinutes: mods.reduce((s, m) => s + m.minutes, 0) };
}

export interface ModuleView {
  module: Omit<ModuleDto, 'quiz'> & { quizQuestions: { q: string; choices: string[] }[] };
  track: { id: TrackId; title: string };
  done: boolean;
  bestScore: number | null;
  bestMax: number | null;
  favorite: boolean;
  reading: { slug: string; title: string; kind: string; reliability: string }[];
  previous: { slug: string; title: string } | null;
  following: { slug: string; title: string } | null;
}

/** Fiche d'un module. Les bonnes réponses et corrections ne sont JAMAIS envoyées avant la validation d'un quiz. */
export async function getModuleView(
  db: Db,
  slug: string,
  userId: string | null,
  opts: { includeDrafts?: boolean } = {},
): Promise<ModuleView | null> {
  const row = await db.academyModule.findUnique({ where: { slug } });
  if (!row || (row.status !== 'PUBLISHED' && !opts.includeDrafts)) return null;
  const m = toDto(row);
  const [prog, fav, entries, siblings] = await Promise.all([
    userId ? db.academyProgress.findUnique({ where: { userId_moduleSlug: { userId, moduleSlug: slug } } }) : null,
    userId ? db.academyFavorite.findUnique({ where: { userId_kind_ref: { userId, kind: 'MODULE', ref: slug } } }) : null,
    db.knowledgeEntry.findMany({
      where: { slug: { in: m.readingSlugs }, status: 'PUBLISHED' },
      select: { slug: true, nameEn: true, nameFr: true, kind: true, reliability: true },
    }),
    db.academyModule.findMany({
      where: { trackId: m.trackId, status: 'PUBLISHED' },
      orderBy: { position: 'asc' },
      select: { slug: true, title: true },
    }),
  ]);
  const idx = siblings.findIndex((s) => s.slug === slug);
  const { quiz, ...rest } = m;
  const byslug = new Map(entries.map((e) => [e.slug, e]));
  return {
    module: { ...rest, quizQuestions: quiz.map((x) => ({ q: x.q, choices: x.choices })) },
    track: { id: m.trackId, title: TRACKS.find((t) => t.id === m.trackId)?.title ?? m.trackId },
    done: Boolean(prog),
    bestScore: prog?.bestScore ?? null,
    bestMax: prog?.bestMax ?? null,
    favorite: Boolean(fav),
    reading: m.readingSlugs.flatMap((s) => {
      const e = byslug.get(s);
      return e ? [{ slug: e.slug, title: e.nameFr ?? e.nameEn, kind: e.kind, reliability: e.reliability }] : [];
    }),
    previous: idx > 0 ? (siblings[idx - 1] ?? null) : null,
    following: idx >= 0 ? (siblings[idx + 1] ?? null) : null,
  };
}

export type CompleteResult = { ok: true; result: QuizResult | null; saved: boolean } | { ok: false; code: 'not_found' | 'invalid' };

/**
 * Valide un quiz (correction expliquée renvoyée) et, si le membre l'a demandé (`save`), enregistre la progression : le suivi reste FACULTATIF.
 * Sans module à quiz, « terminé » suffit. Le meilleur score est conservé.
 */
export async function completeModule(
  prisma: PrismaClient,
  userId: string,
  slug: string,
  answers: readonly (number | null)[] | null,
  save: boolean,
): Promise<CompleteResult> {
  const row = await prisma.academyModule.findUnique({ where: { slug } });
  if (row?.status !== 'PUBLISHED') return { ok: false, code: 'not_found' };
  const quiz = asQuiz(row.quiz);
  if (answers && (answers.length > quiz.length || answers.some((a) => a !== null && !Number.isInteger(a))))
    return { ok: false, code: 'invalid' };
  // Les corrections ne sont renvoyées qu'après une vraie tentative : au moins une réponse choisie.
  const attempted = answers?.some((a) => a !== null) ?? false;
  const result = answers && attempted && quiz.length > 0 ? gradeQuiz(quiz, answers) : null;
  if (save) {
    const prev = await prisma.academyProgress.findUnique({ where: { userId_moduleSlug: { userId, moduleSlug: slug } } });
    const better = result && result.score > (prev?.bestScore ?? -1);
    await prisma.academyProgress.upsert({
      where: { userId_moduleSlug: { userId, moduleSlug: slug } },
      create: { userId, moduleSlug: slug, bestScore: result?.score ?? null, bestMax: result?.max ?? null },
      update: better ? { bestScore: result.score, bestMax: result.max } : {},
    });
  }
  return { ok: true, result, saved: save };
}

export async function resetProgress(prisma: PrismaClient, userId: string): Promise<number> {
  return (await prisma.academyProgress.deleteMany({ where: { userId } })).count;
}

export async function setFavorite(
  prisma: PrismaClient,
  userId: string,
  kind: 'MODULE' | 'ENTRY',
  ref: string,
  on: boolean,
): Promise<boolean> {
  if (!/^[a-z0-9][a-z0-9._-]{0,120}$/u.test(ref)) return false;
  if (
    kind === 'MODULE'
      ? !(await prisma.academyModule.findFirst({ where: { slug: ref, status: 'PUBLISHED' }, select: { id: true } }))
      : !(await prisma.knowledgeEntry.findFirst({ where: { slug: ref, status: 'PUBLISHED' }, select: { id: true } }))
  )
    return false;
  if (on) {
    const count = await prisma.academyFavorite.count({ where: { userId } });
    if (count >= 100) return false;
    await prisma.academyFavorite.upsert({ where: { userId_kind_ref: { userId, kind, ref } }, create: { userId, kind, ref }, update: {} });
  } else await prisma.academyFavorite.deleteMany({ where: { userId, kind, ref } });
  return true;
}

export async function listFavorites(db: Db, userId: string): Promise<{ kind: string; ref: string; title: string }[]> {
  const favs = await db.academyFavorite.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 100 });
  const mod = await db.academyModule.findMany({
    where: { slug: { in: favs.filter((f) => f.kind === 'MODULE').map((f) => f.ref) }, status: 'PUBLISHED' },
    select: { slug: true, title: true },
  });
  const ent = await db.knowledgeEntry.findMany({
    where: { slug: { in: favs.filter((f) => f.kind === 'ENTRY').map((f) => f.ref) }, status: 'PUBLISHED' },
    select: { slug: true, nameEn: true, nameFr: true },
  });
  const titles = new Map<string, string>([
    ...mod.map((m) => [`MODULE:${m.slug}`, m.title] as const),
    ...ent.map((e) => [`ENTRY:${e.slug}`, e.nameFr ?? e.nameEn] as const),
  ]);
  return favs.flatMap((f) => {
    const t = titles.get(`${f.kind}:${f.ref}`);
    return t ? [{ kind: f.kind, ref: f.ref, title: t }] : [];
  });
}

export async function searchAcademy(
  db: Db,
  query: string,
): Promise<{ slug: string; title: string; summary: string; trackId: string; score: number }[]> {
  const mods = await publishedModules(db);
  return searchModules(mods, query).map(({ module, score }) => ({
    slug: module.slug,
    title: module.title,
    summary: module.summary,
    trackId: module.trackId,
    score,
  }));
}

// ───────────────────────────── contributions des membres
export const CONTRIBUTION_KINDS = ['TIP', 'CORRECTION', 'QUESTION'] as const;
export type ContributionKind = (typeof CONTRIBUTION_KINDS)[number];

export type SubmitResult = { ok: true; id: string } | { ok: false; code: 'invalid' | 'too_many' | 'unknown_target'; message: string };

/** Un membre propose une astuce, une correction ou une question. Relue par le staff ; rien n'est publié automatiquement. 5 propositions en attente au plus. */
export async function submitContribution(
  prisma: PrismaClient,
  userId: string,
  input: { kind: string; targetSlug?: string | null; text: string },
): Promise<SubmitResult> {
  const text = input.text.replace(/\s+/gu, ' ').trim();
  if (!(CONTRIBUTION_KINDS as readonly string[]).includes(input.kind))
    return { ok: false, code: 'invalid', message: 'Type de proposition inconnu.' };
  if (text.length < 10 || text.length > 1000)
    return { ok: false, code: 'invalid', message: 'Votre texte doit faire de 10 à 1 000 caractères.' };
  if (/(https?:\/\/|www\.|discord\.gg|<[a-z/!][^>]*>)/iu.test(text))
    return { ok: false, code: 'invalid', message: 'Pas de lien ni de HTML : citez le nom de la fiche concernée.' };
  const trimmedTarget = input.targetSlug?.trim();
  const target = trimmedTarget === undefined || trimmedTarget === '' ? null : trimmedTarget;
  if (target) {
    if (!/^[a-z0-9][a-z0-9._-]{0,120}$/u.test(target)) return { ok: false, code: 'unknown_target', message: 'Fiche inconnue.' };
    const ok =
      (await prisma.knowledgeEntry.findFirst({ where: { slug: target, status: 'PUBLISHED' }, select: { id: true } })) ??
      (await prisma.academyModule.findFirst({ where: { slug: target, status: 'PUBLISHED' }, select: { id: true } }));
    if (!ok) return { ok: false, code: 'unknown_target', message: 'Fiche inconnue.' };
  }
  if ((await prisma.academyContribution.count({ where: { authorId: userId, status: 'PENDING' } })) >= 5)
    return { ok: false, code: 'too_many', message: 'Vous avez déjà 5 propositions en attente de relecture.' };
  const row = await prisma.academyContribution.create({ data: { authorId: userId, kind: input.kind, targetSlug: target, text } });
  return { ok: true, id: row.id };
}

export interface AcademyContributionDto {
  id: string;
  kind: string;
  targetSlug: string | null;
  text: string;
  status: string;
  createdAt: Date;
  reviewNote: string | null;
}

export async function listContributions(db: Db, status: 'PENDING' | 'ACCEPTED' | 'REJECTED', take = 50): Promise<AcademyContributionDto[]> {
  const rows = await db.academyContribution.findMany({
    where: { status },
    orderBy: { createdAt: status === 'PENDING' ? 'asc' : 'desc' },
    take,
  });
  return rows.map(({ id, kind, targetSlug, text, status: st, createdAt, reviewNote }) => ({
    id,
    kind,
    targetSlug,
    text,
    status: st,
    createdAt,
    reviewNote,
  }));
}

export async function reviewContribution(
  prisma: PrismaClient,
  actor: { userId: string; discordId: string; username: string },
  id: string,
  decision: 'ACCEPTED' | 'REJECTED',
  note: string | null,
  now: Date = new Date(),
): Promise<'ok' | 'not_found' | 'already'> {
  return prisma.$transaction(async (tx) => {
    const row = await tx.academyContribution.findUnique({ where: { id } });
    if (!row) return 'not_found' as const;
    if (row.status !== 'PENDING') return 'already' as const;
    // Réclamation atomique : une seule décision, même si deux relecteurs valident en même temps.
    const claimed = await tx.academyContribution.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: decision, reviewedById: actor.userId, reviewedAt: now, reviewNote: note?.trim() ? note.trim().slice(0, 300) : null },
    });
    if (claimed.count !== 1) return 'already' as const;
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'academy.contribution_reviewed',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'academy_contribution',
      targetId: id,
      details: { decision, kind: row.kind },
    });
    return 'ok' as const;
  });
}

// ───────────────────────────── administration des modules
export async function listAllModules(db: Db): Promise<ModuleDto[]> {
  return (await db.academyModule.findMany({ orderBy: [{ trackId: 'asc' }, { position: 'asc' }] })).map(toDto);
}

export type SaveModuleResult =
  { ok: true; module: ModuleDto } | { ok: false; code: 'invalid' | 'forbidden' | 'conflict' | 'exists'; issues: string[] };

/**
 * Création / correction d'un module par le staff.
 * - `wiki.edit` : crée ou corrige un BROUILLON uniquement ; `wiki.manage` : publie, archive, corrige un module publié.
 * - Un module livré corrigé passe en origine EDITED : l'installation ne le réécrit plus. Version optimiste.
 */
export async function saveModule(
  prisma: PrismaClient,
  actor: { userId: string; discordId: string; username: string; canManage: boolean },
  input: ModuleInput,
  expectedVersion: number | null,
): Promise<SaveModuleResult> {
  const issues = validateModule(input);
  if (issues.length > 0) return { ok: false, code: 'invalid', issues };
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'academy:' + input.slug}, 0))`;
    const cur = await tx.academyModule.findUnique({ where: { slug: input.slug } });
    if (!actor.canManage && (input.status !== 'DRAFT' || (cur && cur.status !== 'DRAFT')))
      return {
        ok: false,
        code: 'forbidden',
        issues: ['Seuls les responsables de l’encyclopédie publient, archivent ou corrigent un module publié.'],
      } as const;
    const data = {
      trackId: input.trackId,
      position: input.position,
      title: input.title.trim(),
      summary: input.summary.trim(),
      objectives: input.objectives.map((s) => s.trim()),
      body: input.body,
      tips: input.tips.map((s) => s.trim()),
      checklist: input.checklist.map((s) => s.trim()),
      quiz: input.quiz as unknown as Prisma.InputJsonValue,
      readingSlugs: input.readingSlugs,
      minutes: input.minutes,
      status: input.status,
      updatedById: actor.userId,
    };
    let row;
    if (!cur) {
      if (expectedVersion !== null) return { ok: false, code: 'conflict', issues: ['Ce module n’existe plus.'] } as const;
      row = await tx.academyModule.create({ data: { slug: input.slug, ...data, origin: 'STAFF' } });
    } else {
      if (expectedVersion === null) return { ok: false, code: 'exists', issues: ['Un module porte déjà cet identifiant.'] } as const;
      if (cur.version !== expectedVersion)
        return { ok: false, code: 'conflict', issues: ['Le module a été modifié entre-temps : rechargez la page.'] } as const;
      row = await tx.academyModule.update({
        where: { slug: input.slug },
        data: { ...data, origin: cur.origin === 'BUILTIN' ? 'EDITED' : cur.origin, version: { increment: 1 } },
      });
    }
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: cur ? 'academy.module_updated' : 'academy.module_created',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'academy_module',
      targetId: input.slug,
      details: { status: input.status, track: input.trackId },
    });
    return { ok: true, module: toDto(row) } as const;
  });
}

export { TRACK_IDS, TRACKS, ACADEMY_LEVELS, ACADEMY_LEVEL_LABELS };
export { gradeQuiz, validateModule, searchModules } from './pure';
export type { ModuleInput, QuizResult } from './pure';
export type { ModuleDef, QuizQuestion, TrackDef, TrackId } from './types';
