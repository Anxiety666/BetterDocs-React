import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  MODULES,
  TRACKS,
  academyOverview,
  completeModule,
  ensureAcademy,
  getModuleView,
  gradeQuiz,
  importMetaForge,
  listContributions,
  refreshKnowledge,
  resetLocalRateLimits,
  resetProgress,
  reviewChange,
  reviewContribution,
  saveModule,
  searchAcademy,
  setFavorite,
  submitContribution,
  validateModule,
  diffData,
  exportMemberData,
  simulateErasure,
  liveDashboard,
  writeEntry,
  type FetchLike,
  type ModuleInput,
} from '@robrun/core';
import { botPrisma, testPrisma } from '../../../test-support/db';

/** PHASE 12.5 — ZOBIUM ACADEMY (parcours sans rôle Discord, quiz, progression facultative, contributions) et ZOBIUM LIVE (veille contrôlée, revue humaine). */
const sample = JSON.parse(readFileSync(new URL('./fixtures/metaforge-sample.json', import.meta.url), 'utf8')) as Record<string, unknown>;
let NOW = new Date('2026-12-10T12:00:00Z');
const deps = () => ({ prisma: testPrisma(), now: () => NOW });
const p = () => testPrisma();
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
const mock = (over: Partial<Record<'items' | 'weapons' | 'heists', unknown>> = {}): FetchLike => {
  return (url) => {
    for (const k of ['items', 'weapons', 'heists'] as const) if (url.endsWith(`/${k}`)) return Promise.resolve(json(over[k] ?? sample[k]));
    return Promise.resolve(new Response('no', { status: 404 }));
  };
};
const staff = { discordId: '910000000000000001', username: 'Responsable' };
let userId: string;
let staffId: string;

beforeEach(async () => {
  NOW = new Date('2026-12-10T12:00:00Z');
  resetLocalRateLimits();
  await p().$executeRawUnsafe(
    'TRUNCATE "AcademyProgress","AcademyFavorite","AcademyContribution","AcademyModule","KnowledgeChange","KnowledgeRevision","KnowledgeChunk","KnowledgeRelation","KnowledgeSource","KnowledgeEntry","KnowledgeImportRun","IntelCache","RateLimitBucket","User" CASCADE',
  );
  userId = (await p().user.create({ data: { discordId: '910000000000000002', username: 'membre', inGuild: true } })).id;
  staffId = (await p().user.create({ data: { discordId: staff.discordId, username: 'staff', inGuild: true } })).id;
});

const draft = (over: Partial<ModuleInput> = {}): ModuleInput => ({
  slug: 'mon-module',
  trackId: 'recrue',
  position: 90,
  title: 'Mon module',
  summary: 'Un résumé assez clair pour la liste.',
  objectives: ['Comprendre une chose'],
  body: 'Un corps de texte suffisamment long pour être valide.',
  tips: ['Une astuce'],
  checklist: ['Une étape'],
  quiz: [{ q: 'Question ?', choices: ['A', 'B'], answer: 1, explain: 'Parce que B.' }],
  readingSlugs: [],
  minutes: 5,
  status: 'DRAFT',
  ...over,
});

describe('ZOBIUM ACADEMY — contenu et installation', () => {
  it('cinq parcours, aucun n’attribue de rôle Discord ; modules valides, quiz expliqués', () => {
    expect(TRACKS.map((t) => t.id)).toEqual(['recrue', 'combattant', 'veteran', 'expert', 'commandement']);
    expect(JSON.stringify(TRACKS).toLowerCase()).not.toMatch(/attribu|role discord|rôle discord/u);
    for (const m of MODULES) {
      expect(validateModule(m), m.slug).toEqual([]);
      for (const q of m.quiz) expect(q.explain.length, m.slug).toBeGreaterThan(10);
    }
  });

  it('ensureAcademy est idempotent et ne réécrit jamais un module corrigé ou créé par le staff', async () => {
    const a = await ensureAcademy(p());
    expect(a.created).toBe(MODULES.length);
    expect((await ensureAcademy(p())).created).toBe(0);
    const first = MODULES[0]!;
    const cur = await p().academyModule.findUniqueOrThrow({ where: { slug: first.slug } });
    const r = await saveModule(
      p(),
      { userId: staffId, ...staff, canManage: true },
      { ...draft(), ...first, status: 'PUBLISHED', title: 'Titre corrigé' },
      cur.version,
    );
    expect(r.ok).toBe(true);
    await ensureAcademy(p());
    const after = await p().academyModule.findUniqueOrThrow({ where: { slug: first.slug } });
    expect(after.title).toBe('Titre corrigé');
    expect(after.origin).toBe('EDITED');
  });
});

describe('ZOBIUM ACADEMY — apprentissage', () => {
  beforeEach(async () => void (await ensureAcademy(p())));

  it('aucune bonne réponse n’est envoyée avant la validation ; correction expliquée ensuite', async () => {
    const slug = MODULES.find((m) => m.quiz.length > 0)!.slug;
    const view = await getModuleView(p(), slug, userId);
    expect(JSON.stringify(view)).not.toContain('explain');
    expect(JSON.stringify(view)).not.toContain('"answer"');
    const q = MODULES.find((m) => m.slug === slug)!.quiz;
    const res = await completeModule(
      p(),
      userId,
      slug,
      q.map((x) => x.answer),
      false,
    );
    expect(res).toMatchObject({ ok: true, saved: false });
    if (res.ok) {
      expect(res.result?.score).toBe(q.length);
      expect(res.result?.results[0]?.explain).toBeTruthy();
    }
    expect(await p().academyProgress.count()).toBe(0); // suivi facultatif : rien enregistré sans demande
  });

  it('progression enregistrée seulement si demandée ; meilleur score conservé ; réinitialisable', async () => {
    const m = MODULES.find((x) => x.quiz.length > 1)!;
    const good = m.quiz.map((x) => x.answer);
    const bad = m.quiz.map((x) => (x.answer + 1) % x.choices.length);
    await completeModule(p(), userId, m.slug, good, true);
    await completeModule(p(), userId, m.slug, bad, true);
    const row = await p().academyProgress.findFirstOrThrow({ where: { userId } });
    expect(row.bestScore).toBe(m.quiz.length);
    expect(await completeModule(p(), userId, 'inconnu', [], true)).toMatchObject({ ok: false, code: 'not_found' });
    expect(await completeModule(p(), userId, m.slug, [1.5], true)).toMatchObject({ ok: false, code: 'invalid' });
    const ov = await academyOverview(p(), userId);
    expect(ov.tracks.flatMap((t) => t.modules).some((x) => x.done)).toBe(true);
    expect(await resetProgress(p(), userId)).toBe(1);
  });

  it('favoris, recherche intelligente et notation pure', async () => {
    const slug = MODULES[0]!.slug;
    expect(await setFavorite(p(), userId, 'MODULE', slug, true)).toBe(true);
    expect(await setFavorite(p(), userId, 'MODULE', 'nexiste-pas', true)).toBe(false);
    expect(await setFavorite(p(), userId, 'MODULE', '../etc', true)).toBe(false);
    expect(await p().academyFavorite.count()).toBe(1);
    expect(await setFavorite(p(), userId, 'MODULE', slug, false)).toBe(true);
    const hits = await searchAcademy(p(), MODULES[0]!.title);
    expect(hits[0]?.slug).toBe(slug);
    expect(gradeQuiz([{ q: 'a', choices: ['x', 'y'], answer: 0, explain: 'e' }], [null]).score).toBe(0);
  });
});

describe('ZOBIUM ACADEMY — contributions et administration', () => {
  beforeEach(async () => void (await ensureAcademy(p())));

  it('proposition : 10–1000 caractères, pas de lien, 5 en attente au plus, cible connue', async () => {
    const t = (text: string, extra: object = {}) => submitContribution(p(), userId, { kind: 'TIP', text, ...extra });
    expect(await t('court')).toMatchObject({ ok: false, code: 'invalid' });
    expect(await t('Voyez https://exemple.test pour plus')).toMatchObject({ ok: false, code: 'invalid' });
    expect(await t('Une astuce valable et assez longue', { targetSlug: 'inconnu' })).toMatchObject({ ok: false, code: 'unknown_target' });
    expect(await submitContribution(p(), userId, { kind: 'PIRATE', text: 'Une astuce valable et assez longue' })).toMatchObject({
      ok: false,
    });
    for (let i = 0; i < 5; i++) expect((await t(`Astuce numéro ${i} assez longue`)).ok).toBe(true);
    expect(await t('Une sixième astuce assez longue')).toMatchObject({ ok: false, code: 'too_many' });
    const list = await listContributions(p(), 'PENDING');
    expect(list).toHaveLength(5);
    expect(await reviewContribution(p(), { userId: staffId, ...staff }, list[0]!.id, 'ACCEPTED', 'Merci', NOW)).toBe('ok');
    expect(await reviewContribution(p(), { userId: staffId, ...staff }, list[0]!.id, 'REJECTED', null, NOW)).toBe('already');
    expect(await reviewContribution(p(), { userId: staffId, ...staff }, 'x'.repeat(25), 'REJECTED', null, NOW)).toBe('not_found');
    // Rien n'est publié automatiquement : les modules n'ont pas bougé.
    expect(await p().academyModule.count({ where: { origin: 'STAFF' } })).toBe(0);
  });

  it('saveModule : wiki.edit = brouillons seulement ; publication réservée ; version optimiste ; doublon refusé', async () => {
    const editor = { userId: staffId, ...staff, canManage: false };
    const manager = { ...editor, canManage: true };
    expect((await saveModule(p(), editor, draft(), null)).ok).toBe(true);
    expect(await saveModule(p(), editor, draft({ status: 'PUBLISHED' }), 1)).toMatchObject({ ok: false, code: 'forbidden' });
    expect(await saveModule(p(), editor, draft(), null)).toMatchObject({ ok: false, code: 'exists' });
    expect(await saveModule(p(), manager, draft({ title: 'Autre' }), 99)).toMatchObject({ ok: false, code: 'conflict' });
    const pub = await saveModule(p(), manager, draft({ status: 'PUBLISHED' }), 1);
    expect(pub.ok).toBe(true);
    // Un module publié ne peut plus être modifié par un simple rédacteur.
    expect(await saveModule(p(), editor, draft({ title: 'Titre modifié' }), 2)).toMatchObject({ ok: false, code: 'forbidden' });
    expect(await saveModule(p(), manager, draft({ summary: 'voir http://x.test' }), 2)).toMatchObject({ ok: false, code: 'invalid' });
    expect(await getModuleView(p(), 'mon-module', userId)).not.toBeNull();
    await saveModule(p(), manager, draft({ status: 'ARCHIVED' }), 2);
    expect(await getModuleView(p(), 'mon-module', userId)).toBeNull();
  });
});

describe('quiz sans tentative', () => {
  it('aucune correction n’est renvoyée sans au moins une réponse choisie', async () => {
    await ensureAcademy(p());
    const m = MODULES.find((x) => x.quiz.length > 0)!;
    const none = await completeModule(p(), userId, m.slug, [], false);
    expect(none).toMatchObject({ ok: true, result: null });
    const nulls = await completeModule(
      p(),
      userId,
      m.slug,
      m.quiz.map(() => null),
      false,
    );
    expect(nulls).toMatchObject({ ok: true, result: null });
  });
});

describe('ZOBIUM LIVE — veille contrôlée', () => {
  it('détecte les nouveautés en BROUILLON (jamais publiées), puis aucune différence ; intervalle minimal respecté', async () => {
    await importMetaForge(deps(), mock());
    const r1 = await refreshKnowledge(deps(), staff, mock());
    expect(r1.ok).toBe(true);
    if (r1.ok) expect(r1.created).toBe(0);
    const again = await refreshKnowledge(deps(), staff, mock());
    expect(again).toMatchObject({ ok: false, code: 'cooldown' });
    NOW = new Date(NOW.getTime() + 20 * 60_000);
    const r3 = await refreshKnowledge(deps(), staff, mock());
    expect(r3.ok).toBe(true);
  });

  it('une fiche nouvelle côté source arrive en brouillon à valider ; refus = archivée ; validation humaine requise', async () => {
    // Base vide : toute fiche de la source est « nouvelle ».
    const r = await refreshKnowledge(deps(), staff, mock());
    expect(r.ok).toBe(true);
    const drafts = await p().knowledgeEntry.count({ where: { status: 'DRAFT' } });
    expect(drafts).toBeGreaterThan(0);
    expect(await p().knowledgeEntry.count({ where: { status: 'PUBLISHED' } })).toBe(0); // aucune publication automatique
    const ch = await p().knowledgeChange.findFirstOrThrow({ where: { change: 'NEW', state: 'PENDING' } });
    const actor = { userId: staffId, ...staff };
    expect(await reviewChange(p(), actor, ch.id, 'VALIDATED', null, NOW)).toBe('ok');
    expect((await p().knowledgeEntry.findUniqueOrThrow({ where: { slug: ch.slug } })).status).toBe('PUBLISHED');
    expect(await reviewChange(p(), actor, ch.id, 'REJECTED', null, NOW)).toBe('already');
    const ch2 = await p().knowledgeChange.findFirstOrThrow({ where: { change: 'NEW', state: 'PENDING' } });
    expect(await reviewChange(p(), actor, ch2.id, 'REJECTED', 'Hors sujet', NOW)).toBe('ok');
    expect((await p().knowledgeEntry.findUniqueOrThrow({ where: { slug: ch2.slug } })).status).toBe('ARCHIVED');
    const dash = await liveDashboard(p(), NOW);
    expect(dash.runs.length).toBe(1);
  });

  it('source indisponible : aucune modification, échec consigné', async () => {
    await importMetaForge(deps(), mock());
    const before = await p().knowledgeEntry.count();
    await p().$executeRawUnsafe('TRUNCATE "IntelCache"'); // plus de cache : la source est réellement interrogée
    const r = await refreshKnowledge(deps(), staff, () => Promise.resolve(new Response('no', { status: 503 })));
    expect(before).toBe(await p().knowledgeEntry.count());
    expect(r.ok).toBe(false);
  });

  it('correction manuelle préservée : champ verrouillé jamais écrasé, changement journalisé comme protégé', async () => {
    await importMetaForge(deps(), mock());
    const e = await p().knowledgeEntry.findFirstOrThrow({ where: { kind: 'WEAPON', status: 'PUBLISHED' } });
    await writeEntry(
      p(),
      { slug: e.slug, kind: 'WEAPON', category: e.category, nameEn: e.nameEn, summary: 'Résumé corrigé à la main pour le test.' },
      'MANUAL',
      { discordId: staff.discordId, name: staff.username },
      NOW,
    );
    NOW = new Date(NOW.getTime() + 3_600_000);
    const items = JSON.parse(JSON.stringify(sample.weapons)) as unknown;
    const r = await refreshKnowledge(deps(), staff, mock({ weapons: items }));
    expect(r.ok).toBe(true);
    expect((await p().knowledgeEntry.findUniqueOrThrow({ where: { slug: e.slug } })).summary).toBe(
      'Résumé corrigé à la main pour le test.',
    );
  });

  it('une mise à jour d’une fiche PUBLIÉE n’est JAMAIS appliquée à la détection : proposition à valider, refus = fiche inchangée', async () => {
    await importMetaForge(deps(), mock());
    const w = await p().knowledgeEntry.findFirstOrThrow({ where: { kind: 'WEAPON', status: 'PUBLISHED' } });
    NOW = new Date(NOW.getTime() + 3_600_000);
    // On modifie directement la fiche publiée pour simuler une divergence avec la source, puis on lance la veille.
    await p().knowledgeEntry.update({ where: { slug: w.slug }, data: { summary: 'Valeur locale différente de la source.' } });
    const r = await refreshKnowledge(deps(), staff, mock());
    expect(r.ok).toBe(true);
    const still = await p().knowledgeEntry.findUniqueOrThrow({ where: { slug: w.slug } });
    expect(still.summary).toBe('Valeur locale différente de la source.'); // rien d'écrit sans validation
    const ch = await p().knowledgeChange.findFirst({ where: { slug: w.slug, change: 'UPDATED', state: 'PENDING' } });
    expect(ch).not.toBeNull();
    if (!ch) return;
    expect(ch.proposed).not.toBeNull();
    const actor = { userId: staffId, ...staff };
    expect(await reviewChange(p(), actor, ch.id, 'REJECTED', null, NOW)).toBe('ok');
    expect((await p().knowledgeEntry.findUniqueOrThrow({ where: { slug: w.slug } })).summary).toBe(
      'Valeur locale différente de la source.',
    );
  });

  it('deux décisions simultanées sur le même changement : une seule est enregistrée', async () => {
    await refreshKnowledge(deps(), staff, mock());
    const ch = await p().knowledgeChange.findFirstOrThrow({ where: { change: 'NEW', state: 'PENDING' } });
    const actor = { userId: staffId, ...staff };
    const res = await Promise.all([
      reviewChange(p(), actor, ch.id, 'VALIDATED', null, NOW),
      reviewChange(p(), actor, ch.id, 'REJECTED', null, NOW),
    ]);
    expect(res.filter((x) => x === 'ok')).toHaveLength(1);
    const audits = await p().auditLog.count({ where: { action: 'knowledge.change_reviewed', targetId: ch.id } });
    expect(audits).toBe(1);
  });

  it('diff : champs ajoutés, modifiés, retirés', () => {
    const d = diffData({ a: 1, b: { c: 2 }, z: 'x' }, { a: 1, b: { c: 3 }, n: true });
    expect(d.map((x) => x.path).sort()).toEqual(['b.c', 'n', 'z']);
  });
});

describe('RGPD et droits PostgreSQL', () => {
  beforeEach(async () => void (await ensureAcademy(p())));

  it('export, simulation et anonymisation couvrent progression, favoris et propositions ; une proposition acceptée est détachée', async () => {
    const m = MODULES.find((x) => x.quiz.length > 0)!;
    await completeModule(
      p(),
      userId,
      m.slug,
      m.quiz.map((q) => q.answer),
      true,
    );
    await setFavorite(p(), userId, 'MODULE', m.slug, true);
    await submitContribution(p(), userId, { kind: 'TIP', text: 'Une proposition en attente de relecture.' });
    await submitContribution(p(), userId, { kind: 'TIP', text: 'Une proposition qui sera acceptée.' });
    const acc = (await listContributions(p(), 'PENDING')).find((c) => c.text.includes('acceptée'))!;
    await reviewContribution(p(), { userId: staffId, ...staff }, acc.id, 'ACCEPTED', null, NOW);
    const discordId = '910000000000000002';
    const exp = await exportMemberData(p(), discordId, NOW);
    expect(exp.academy.progress).toHaveLength(1);
    expect(exp.academy.favorites).toHaveLength(1);
    expect(exp.academy.contributions).toHaveLength(2);
    expect(JSON.stringify(await simulateErasure(p(), discordId))).toContain('académie');
    await p().$queryRaw`SELECT public."robrun_privacy_anonymize"(${discordId}, false)`;
    expect(await p().academyProgress.count()).toBe(0);
    expect(await p().academyFavorite.count()).toBe(0);
    expect(await p().academyContribution.count({ where: { status: 'PENDING' } })).toBe(0);
    const kept = await p().academyContribution.findUniqueOrThrow({ where: { id: acc.id } });
    expect(kept.authorId).toBeNull(); // le texte accepté reste utile au contenu, sans lien avec le membre
  });

  it.runIf(Boolean(process.env.TEST_BOT_DATABASE_URL))('le bot n’a AUCUN droit sur l’académie ni sur la veille', async () => {
    const bot = botPrisma();
    await expect(bot.academyModule.findMany()).rejects.toThrow();
    await expect(bot.academyProgress.count()).rejects.toThrow();
    await expect(bot.knowledgeChange.count()).rejects.toThrow();
  });
});
