import { beforeEach, describe, expect, it } from 'vitest';
import {
  approveWipe,
  computeBalance,
  computeSessionStats,
  getActiveSession,
  initializeTreasury,
  listCorrectionHistory,
  previewWipe,
  recordContribution,
  recordTreasuryEntry,
  requestWipe,
} from '@robrun/core';
import {
  handleApplyCorrection,
  handleCorrectionHistory,
  handleCorrectionMembers,
  handleCorrectionTargets,
  handlePreviewCorrection,
} from '@/server/handlers/corrections';
import { visibleRoutes } from '@/lib/routes';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, login, request, type LoginResult } from './helpers';
import { C, member, newKey, setupPhase3, type Env } from './phase3-helpers';

/**
 * PHASE 8.1 — Corrections financières : réutilisation des services existants, motif obligatoire, aperçu sans écriture, confirmation,
 * annulation unique, reprise unique (même en concurrence), séparation joueur / banque, session archivée en lecture seule, droits.
 */
const PLAYER = '930000000000000001';
const DAY = 86_400_000;
const REASON = 'Erreur de saisie constatée';

let env: Env;
let owner: LoginResult;
const db = () => testPrisma();
const prisma = () => env.deps.prisma;
const now = () => env.deps.now();
const CAP = { discordId: '830000000000555501', username: 'capitaine' };
const opt = (s: LoginResult | null, extra: Record<string, unknown> = {}) => ({
  ...(s ? { cookie: s.cookie!, csrf: s.csrf! } : {}),
  ...extra,
});
const post = (h: typeof handleApplyCorrection, s: LoginResult | null, body: unknown, extra: Record<string, unknown> = {}) =>
  h(env.deps, request('/api/corrections', opt(s, { method: 'POST', body, ...extra })));
const withDate = (b: Record<string, unknown>) => (b.action === 'ADD' || b.action === 'REDO' ? { occurredAt: at(), ...b } : b);
/** Version actuelle de l'écriture visée (l'écran l'envoie avec l'aperçu ; l'exécution l'exige). */
const versionOf = async (b: Record<string, unknown>): Promise<number | undefined> => {
  if (typeof b.targetId !== 'string' || b.action === 'ADD' || b.action === 'REDO') return undefined;
  const where = { where: { id: b.targetId }, select: { version: true } };
  const row = b.scope === 'BANK' ? await db().treasuryEntry.findUnique(where) : await db().contribution.findUnique(where);
  return row?.version;
};
const apply = async (s: LoginResult | null, body: Record<string, unknown>) => {
  const expectedVersion = body.expectedVersion ?? (await versionOf(body));
  return post(handleApplyCorrection, s, {
    reason: REASON,
    idempotencyKey: newKey(),
    confirm: true,
    ...(expectedVersion === undefined ? {} : { expectedVersion }),
    ...withDate(body),
  });
};
const preview = (s: LoginResult | null, body: Record<string, unknown>) =>
  post(handlePreviewCorrection, s, { reason: REASON, ...withDate(body) });
const at = () => new Date(now().getTime() - 3600_000).toISOString();
interface Body {
  preview: { memberFigures?: { earnedBefore: string; earnedAfter: string }; warnings: string[] };
  entry: { id: string };
  items: { id: string; action: string; previousAmount: string | null; newAmount: string | null; reason: string }[];
  targets: { id: string; status: string; redone: boolean }[];
  members: { discordId: string }[];
  total: number;
  sessionId: string;
}
const json = async (r: Response) => (await r.json()) as Body;

beforeEach(async () => {
  env = await setupPhase3();
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  await db().user.create({ data: { discordId: PLAYER, username: 'joueur', inGuild: true, roleIds: [], rolesVerifiedAt: now() } });
  owner = await login(env, OWNER_ID);
});

async function contribute(amount: string, kind: 'CONTRIBUTION' | 'EXPENSE' = 'CONTRIBUTION') {
  const r = await recordContribution(prisma(), {
    actor: CAP,
    memberDiscordId: PLAYER,
    kind,
    input: { amount, contributedAt: new Date(now().getTime() - DAY), comment: null },
    idempotencyKey: newKey(),
    now: now(),
  });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.contribution;
}
async function initBank() {
  await initializeTreasury(prisma(), {
    actor: CAP,
    amount: '5000',
    effectiveAt: new Date(now().getTime() - 5 * DAY),
    note: 'Montant lu dans le jeu',
    idempotencyKey: newKey(),
    now: now(),
  });
}
async function income(amount: string) {
  const e = await recordTreasuryEntry(prisma(), {
    actor: CAP,
    kind: 'INCOME',
    categoryId: 'tcat-recettes',
    input: { amount, occurredAt: new Date(now().getTime() - DAY), comment: null },
    idempotencyKey: newKey(),
    now: now(),
  });
  if (!e.ok) throw new Error(JSON.stringify(e));
  return e.entry;
}
const stats = async () => computeSessionStats(prisma(), (await getActiveSession(prisma()))!.id);

describe('corrections — accès', () => {
  it('401 sans connexion, 403 sans droit, CSRF/origine exigés, droit sous-jacent exigé', async () => {
    expect((await preview(null, { scope: 'MEMBER', action: 'ADD' })).status).toBe(401);
    expect((await handleCorrectionHistory(env.deps, request('/api/corrections'))).status).toBe(401);
    const plain = (await member(env, 'simple', [C.MEMBRE])).session;
    expect((await handleCorrectionHistory(env.deps, request('/api/corrections', opt(plain)))).status).toBe(403);
    expect((await preview(plain, { scope: 'MEMBER', action: 'ADD', memberDiscordId: PLAYER, amount: '5' })).status).toBe(403);
    expect((await handleCorrectionTargets(env.deps, request('/api/corrections/targets?scope=BANK', opt(plain)))).status).toBe(403);
    expect((await handleCorrectionMembers(env.deps, request('/api/corrections/members?q=jo', opt(plain)))).status).toBe(403);
    // Origine et CSRF.
    const body = { scope: 'MEMBER', action: 'ADD', memberDiscordId: PLAYER, amount: '5', reason: REASON };
    expect((await post(handlePreviewCorrection, owner, body, { origin: 'https://evil.example' })).status).toBe(403);
    expect(
      (await handlePreviewCorrection(env.deps, request('/api/corrections/preview', { method: 'POST', cookie: owner.cookie!, body })))
        .status,
    ).toBe(403);
    expect(await db().financialCorrection.count()).toBe(0);
  });

  it('corrections.apply seul ne suffit pas : il faut aussi le droit d’écriture habituel ; les droits ne sont jamais accordés d’office', async () => {
    await db().rolePermission.create({ data: { roleId: C.VIEW, permission: 'corrections.apply' } });
    const only = (await member(env, 'seulement', [C.VIEW])).session;
    const r = await preview(only, { scope: 'MEMBER', action: 'ADD', memberDiscordId: PLAYER, amount: '5' });
    expect(r.status).toBe(403);
    // Aucune permission corrections.* n'existe dans les rôles de base ou les modèles.
    expect(
      await db().rolePermission.count({ where: { permission: { startsWith: 'corrections.' }, roleId: { notIn: [C.VIEW, C.FONDATEUR] } } }),
    ).toBe(0);
  });

  it('le menu ne montre /corrections qu’aux titulaires d’un droit corrections.*', () => {
    expect(visibleRoutes(new Set(['dashboard.view'])).some((r) => r.href === '/corrections')).toBe(false);
    expect(visibleRoutes(new Set(['corrections.view'])).some((r) => r.href === '/corrections')).toBe(true);
  });

  it('un titulaire corrections.view lit l’historique mais ne peut rien appliquer', async () => {
    await db().rolePermission.create({ data: { roleId: C.VIEW, permission: 'corrections.view' } });
    const viewer = (await member(env, 'lecteur', [C.VIEW])).session;
    expect((await handleCorrectionHistory(env.deps, request('/api/corrections', opt(viewer)))).status).toBe(200);
    expect((await apply(viewer, { scope: 'MEMBER', action: 'ADD', memberDiscordId: PLAYER, amount: '5' })).status).toBe(403);
  });
});

describe('corrections — joueur', () => {
  it('aperçu sans écriture, puis ajout avec trace et recalcul', async () => {
    const body = { scope: 'MEMBER', action: 'ADD', memberDiscordId: PLAYER, amount: '250', contributionKind: 'CONTRIBUTION' };
    const p = await preview(owner, body);
    expect(p.status).toBe(200);
    expect((await json(p)).preview.memberFigures).toMatchObject({ earnedBefore: '0', earnedAfter: '250' });
    expect(await db().contribution.count()).toBe(0);
    expect(await db().financialCorrection.count()).toBe(0);

    const r = await apply(owner, { ...body, occurredAt: new Date(now().getTime() - 3600_000).toISOString() });
    expect(r.status).toBe(201);
    expect((await stats()).earned).toBe('250');
    const trace = await db().financialCorrection.findFirstOrThrow();
    expect(trace).toMatchObject({ scope: 'MEMBER', action: 'ADD', memberDiscordId: PLAYER, byDiscordId: OWNER_ID, reason: REASON });
    expect(trace.contributionId).not.toBeNull();
    expect(trace.entryId).toBeNull();
  });

  it('refuse sans motif, sans confirmation, avec un montant en nombre JSON, et ne crée rien', async () => {
    const base = { scope: 'MEMBER', action: 'ADD', memberDiscordId: PLAYER, amount: '10' };
    expect((await apply(owner, { ...base, reason: '' })).status).toBe(422);
    expect((await apply(owner, { ...base, reason: 'abc' })).status).toBe(422);
    expect((await apply(owner, { ...base, confirm: false })).status).toBe(400);
    expect((await apply(owner, { ...base, amount: 10 })).status).toBe(400);
    expect((await apply(owner, { ...base, amount: '0' })).status).toBe(422);
    expect((await apply(owner, { ...base, unknown: 1 })).status).toBe(400);
    expect(await db().contribution.count()).toBe(0);
  });

  it('retirer un montant = baisse partielle qui garde l’ancien montant ; trop retirer est refusé', async () => {
    const c = await contribute('1000');
    const r = await apply(owner, { scope: 'MEMBER', action: 'REMOVE', targetId: c.id, amount: '300' });
    expect(r.status).toBe(201);
    expect((await stats()).earned).toBe('700');
    const revs = await db().contributionRevision.findMany({ where: { contributionId: c.id } });
    expect(revs.some((x) => x.previousAmount.toFixed(0) === '1000')).toBe(true);
    const too = await apply(owner, { scope: 'MEMBER', action: 'REMOVE', targetId: c.id, amount: '700' });
    expect(too.status).toBe(422);
    expect((await stats()).earned).toBe('700');
  });

  it('annuler : une seule fois ; deuxième annulation et correction d’une écriture annulée refusées', async () => {
    const c = await contribute('400');
    expect((await apply(owner, { scope: 'MEMBER', action: 'CANCEL', targetId: c.id })).status).toBe(201);
    expect((await stats()).earned).toBe('0');
    const again = await apply(owner, { scope: 'MEMBER', action: 'CANCEL', targetId: c.id });
    expect(again.status).toBe(409);
    expect((await apply(owner, { scope: 'MEMBER', action: 'CORRECT', targetId: c.id, amount: '10' })).status).toBe(409);
    expect(await db().contribution.count({ where: { id: c.id, status: 'CANCELLED' } })).toBe(1);
  });

  it('refaire une annulée : une seule fois, même en concurrence', async () => {
    const c = await contribute('400');
    await apply(owner, { scope: 'MEMBER', action: 'CANCEL', targetId: c.id });
    const redo = () => apply(owner, { scope: 'MEMBER', action: 'REDO', targetId: c.id, amount: '450' });
    const res = await Promise.all([redo(), redo(), redo()]);
    const codes = res.map((r) => r.status).sort();
    expect(codes.filter((s) => s === 201)).toHaveLength(1);
    expect(codes.filter((s) => s === 409)).toHaveLength(2);
    expect((await stats()).earned).toBe('450');
    expect(await db().financialCorrection.count({ where: { action: 'REDO' } })).toBe(1);
    // Reprise d'une écriture non annulée refusée.
    const live = await contribute('50');
    expect((await apply(owner, { scope: 'MEMBER', action: 'REDO', targetId: live.id, amount: '50' })).status).toBe(409);
  });

  it('même clé d’idempotence = pas de doublon ; même clé et autres données = 409', async () => {
    const body = {
      scope: 'MEMBER',
      action: 'ADD',
      memberDiscordId: PLAYER,
      amount: '30',
      idempotencyKey: newKey(),
      contributionKind: 'CONTRIBUTION',
      occurredAt: at(),
    };
    expect((await apply(owner, body)).status).toBe(201);
    expect((await apply(owner, body)).status).toBe(200);
    expect(await db().contribution.count()).toBe(1);
    expect((await apply(owner, { ...body, amount: '31' })).status).toBe(409);
  });

  it('un membre inconnu ou une écriture inconnue donnent 404 sans fuite', async () => {
    expect((await apply(owner, { scope: 'MEMBER', action: 'ADD', memberDiscordId: '939999999999999999', amount: '5' })).status).toBe(404);
    expect((await apply(owner, { scope: 'MEMBER', action: 'CANCEL', targetId: 'inconnue-123', expectedVersion: 1 })).status).toBe(404);
  });
});

describe('corrections — durcissements (revue de sécurité)', () => {
  it('un ajout ne peut pas viser une écriture existante (contournement de la hiérarchie), à l’aperçu comme à l’exécution', async () => {
    const c = await contribute('100');
    const body = {
      scope: 'MEMBER',
      action: 'ADD',
      memberDiscordId: OWNER_ID,
      targetId: c.id,
      amount: '5',
      contributionKind: 'CONTRIBUTION',
    };
    expect((await preview(owner, body)).status).toBe(422);
    expect((await apply(owner, body)).status).toBe(422);
    expect(await db().contribution.count({ where: { memberDiscordId: OWNER_ID } })).toBe(0);
  });

  it('la version de l’écriture est exigée à l’exécution (celle de l’aperçu fait foi) et une version périmée est refusée', async () => {
    const c = await contribute('100');
    const raw = { scope: 'MEMBER', action: 'CANCEL', targetId: c.id, reason: REASON, idempotencyKey: newKey(), confirm: true };
    expect((await post(handleApplyCorrection, owner, raw)).status).toBe(422);
    expect((await post(handleApplyCorrection, owner, { ...raw, expectedVersion: 7 })).status).toBe(409);
    expect(await db().contribution.count({ where: { id: c.id, status: 'ACTIVE' } })).toBe(1);
  });

  it('lecture des écritures et recherche de membres : l’historique et members.view sont aussi exigés', async () => {
    await db().rolePermission.createMany({
      data: ['corrections.apply', 'contributions.create', 'treasury.create'].map((permission) => ({ roleId: C.VIEW, permission })),
    });
    const s = (await member(env, 'limite', [C.VIEW])).session;
    const t = (path: string) => handleCorrectionTargets(env.deps, request(path, opt(s)));
    expect((await t(`/api/corrections/targets?scope=MEMBER&member=${PLAYER}`)).status).toBe(403);
    expect((await t('/api/corrections/targets?scope=BANK')).status).toBe(403);
    expect((await handleCorrectionMembers(env.deps, request('/api/corrections/members?q=jou', opt(s)))).status).toBe(403);
  });

  it('une correction appliquée est journalisée (identifiants seulement)', async () => {
    const c = await contribute('321');
    await apply(owner, { scope: 'MEMBER', action: 'CANCEL', targetId: c.id });
    const a = await db().auditLog.findFirstOrThrow({ where: { action: 'correction.cancel' } });
    expect(a.targetId).toBe(c.id);
    expect(JSON.stringify(a.details)).not.toContain('321');
  });
});

describe('corrections — banque et séparation', () => {
  it('une correction de banque ne touche jamais les contributions individuelles', async () => {
    await initBank();
    await contribute('100');
    const e = await income('700');
    const before = await stats();
    const r = await apply(owner, { scope: 'BANK', action: 'CANCEL', targetId: e.id });
    expect(r.status).toBe(201);
    const after = await stats();
    expect(after.earned).toBe(before.earned);
    expect(after.contributionCount).toBe(before.contributionCount);
    expect((await computeBalance(prisma(), null, (await getActiveSession(prisma()))!.id))?.balance).toBe(5000n + 100n);
    const trace = await db().treasuryEntry.findUniqueOrThrow({ where: { id: e.id } });
    expect(trace.status).toBe('CANCELLED');
  });

  it('une correction de joueur varie le solde dérivé (règle métier) et l’aperçu l’annonce', async () => {
    await initBank();
    const c = await contribute('100');
    const p = await json(await preview(owner, { scope: 'MEMBER', action: 'REMOVE', targetId: c.id, amount: '40' }));
    expect(p.preview.warnings.length).toBeGreaterThan(0);
    await apply(owner, { scope: 'MEMBER', action: 'REMOVE', targetId: c.id, amount: '40' });
    expect(await db().treasuryEntry.count({ where: { kind: { not: 'ADJUSTMENT' } } })).toBe(0);
  });

  it('ajouter, corriger puis refaire une écriture de banque', async () => {
    await initBank();
    const add = await apply(owner, {
      scope: 'BANK',
      action: 'ADD',
      entryKind: 'INCOME',
      categoryId: 'tcat-recettes',
      amount: '120',
      occurredAt: new Date(now().getTime() - 3600_000).toISOString(),
    });
    expect(add.status).toBe(201);
    const id = (await json(add)).entry.id;
    expect((await apply(owner, { scope: 'BANK', action: 'CORRECT', targetId: id, amount: '150' })).status).toBe(201);
    expect((await apply(owner, { scope: 'BANK', action: 'CANCEL', targetId: id })).status).toBe(201);
    expect((await apply(owner, { scope: 'BANK', action: 'REDO', targetId: id, amount: '150', categoryId: 'tcat-recettes' })).status).toBe(
      201,
    );
    expect((await apply(owner, { scope: 'BANK', action: 'REDO', targetId: id, amount: '150', categoryId: 'tcat-recettes' })).status).toBe(
      409,
    );
    const hist = await json(await handleCorrectionHistory(env.deps, request('/api/corrections?scope=BANK', opt(owner))));
    expect(hist.total).toBeGreaterThanOrEqual(4);
  });

  it('banque non initialisée : ajout refusé', async () => {
    const r = await apply(owner, { scope: 'BANK', action: 'ADD', entryKind: 'INCOME', categoryId: 'tcat-recettes', amount: '5' });
    expect([409, 422]).toContain(r.status);
    expect(await db().treasuryEntry.count()).toBe(0);
  });
});

describe('corrections — sessions et historique', () => {
  it('une écriture d’une session archivée ne peut plus être corrigée ; l’historique est celui de la session active', async () => {
    const c = await contribute('900');
    await apply(owner, { scope: 'MEMBER', action: 'CORRECT', targetId: c.id, amount: '910' });
    const old = (await getActiveSession(prisma()))!;
    // Wipe sur la BASE DE TEST uniquement (deux administrateurs distincts), jamais ailleurs.
    const a1 = { discordId: OWNER_ID, username: 'fondateur', isPrincipalAdmin: true };
    const a2 = { discordId: '900000000000000002', username: 'fondateur-deux', isPrincipalAdmin: true };
    const terms = { reason: 'Le clan change de serveur', newName: 'Session 2', newServerName: 'EU-12', newServerId: 'srv-12' };
    const fp = (await previewWipe(prisma()))!.fingerprint;
    const req = await requestWipe(prisma(), { actor: a1, terms, confirmation: 'WIPE', fingerprint: fp, now: now() });
    if (!req.ok) throw new Error(JSON.stringify(req));
    const ok = await approveWipe(prisma(), {
      actor: a2,
      requestId: req.request.id,
      confirmation: 'WIPE',
      fingerprint: (await previewWipe(prisma()))!.fingerprint,
      now: now(),
    });
    expect(ok.ok).toBe(true);
    expect((await getActiveSession(prisma()))!.id).not.toBe(old.id);

    for (const body of [
      { scope: 'MEMBER', action: 'CANCEL', targetId: c.id },
      { scope: 'MEMBER', action: 'CORRECT', targetId: c.id, amount: '5' },
      { scope: 'MEMBER', action: 'REMOVE', targetId: c.id, amount: '5' },
    ]) {
      expect((await apply(owner, body)).status).toBe(409);
    }
    expect(await db().contribution.findUniqueOrThrow({ where: { id: c.id } })).toMatchObject({ status: 'ACTIVE' });
    // Une écriture annulée AVANT le Wipe ne peut pas non plus être refaite dans la nouvelle session.
    const hist = await json(await handleCorrectionHistory(env.deps, request('/api/corrections', opt(owner))));
    expect(hist.total).toBe(0);
    expect(hist.sessionId).not.toBe(old.id);
    // L'archive reste consultable avec ses corrections.
    const archive = await listCorrectionHistory(prisma(), { sessionId: old.id, page: 1 });
    expect(archive.total).toBe(1);
  });

  it('l’historique réunit corrections, annulations, ajouts et reprises avec motif, auteur et anciens montants', async () => {
    const c = await contribute('100');
    await apply(owner, { scope: 'MEMBER', action: 'CORRECT', targetId: c.id, amount: '120' });
    await apply(owner, { scope: 'MEMBER', action: 'CANCEL', targetId: c.id });
    await apply(owner, { scope: 'MEMBER', action: 'REDO', targetId: c.id, amount: '125' });
    const h = await json(await handleCorrectionHistory(env.deps, request(`/api/corrections?member=${PLAYER}`, opt(owner))));
    const actions = h.items.map((i) => i.action);
    expect(actions).toEqual(expect.arrayContaining(['CORRECT', 'CANCEL', 'REDO']));
    const corrected = h.items.find((i) => i.action === 'CORRECT');
    expect(corrected).toMatchObject({ previousAmount: '100', newAmount: '120', reason: REASON });
    expect((await handleCorrectionHistory(env.deps, request('/api/corrections?scope=X', opt(owner)))).status).toBe(400);
    expect((await handleCorrectionHistory(env.deps, request('/api/corrections?page=0', opt(owner)))).status).toBe(400);
  });

  it('la liste des écritures ciblables marque les reprises déjà faites', async () => {
    const c = await contribute('100');
    await apply(owner, { scope: 'MEMBER', action: 'CANCEL', targetId: c.id });
    await apply(owner, { scope: 'MEMBER', action: 'REDO', targetId: c.id, amount: '100' });
    const t = await json(
      await handleCorrectionTargets(env.deps, request(`/api/corrections/targets?scope=MEMBER&member=${PLAYER}`, opt(owner))),
    );
    const old = t.targets.find((x) => x.id === c.id);
    expect(old).toMatchObject({ status: 'CANCELLED', redone: true });
    expect((await handleCorrectionTargets(env.deps, request('/api/corrections/targets?scope=MEMBER&member=zz', opt(owner)))).status).toBe(
      400,
    );
  });

  it('recherche de membres : 2 lettres minimum, résultats limités', async () => {
    const none = await json(await handleCorrectionMembers(env.deps, request('/api/corrections/members?q=j', opt(owner))));
    expect(none.members).toEqual([]);
    const some = await json(await handleCorrectionMembers(env.deps, request('/api/corrections/members?q=jou', opt(owner))));
    expect(some.members.map((m) => m.discordId)).toContain(PLAYER);
  });
});

describe('corrections — base de données', () => {
  it('FinancialCorrection est en ajout seul (UPDATE du montant/du motif par le propriétaire refusé, DELETE refusé)', async () => {
    await apply(owner, { scope: 'MEMBER', action: 'ADD', memberDiscordId: PLAYER, amount: '5', contributionKind: 'CONTRIBUTION' });
    const row = await db().financialCorrection.findFirstOrThrow();
    await expect(db().financialCorrection.update({ where: { id: row.id }, data: { reason: 'réécrit en douce' } })).rejects.toThrow();
    await expect(db().financialCorrection.delete({ where: { id: row.id } })).rejects.toThrow();
  });

  it('la base refuse une reprise d’une écriture non annulée', async () => {
    const c = await contribute('10');
    const s = await getActiveSession(prisma());
    await expect(
      db().financialCorrection.create({
        data: {
          sessionId: s!.id,
          scope: 'MEMBER',
          action: 'REDO',
          memberDiscordId: PLAYER,
          contributionId: c.id,
          redoOfContributionId: c.id,
          reason: REASON,
          byDiscordId: OWNER_ID,
          byName: 'x',
          at: now(),
        },
      }),
    ).rejects.toThrow();
  });

  it('l’effacement RGPD d’un membre anonymise ses traces de correction sans toucher aux montants', async () => {
    await apply(owner, { scope: 'MEMBER', action: 'ADD', memberDiscordId: PLAYER, amount: '77', contributionKind: 'CONTRIBUTION' });
    const before = await stats();
    await db().$queryRawUnsafe(`SELECT public.robrun_privacy_anonymize('${PLAYER}', false)`);
    const row = await db().financialCorrection.findFirstOrThrow();
    expect(row.memberDiscordId).not.toBe(PLAYER);
    expect(row.byDiscordId).toBe(OWNER_ID);
    expect(row.reason).toBe(REASON);
    expect((await stats()).earned).toBe(before.earned);
    // L'auteur, lui, est pseudonymisé à son effacement ; le motif, le montant et la session restent.
    await db().$queryRawUnsafe(`SELECT public.robrun_privacy_anonymize('${OWNER_ID}', false)`);
    const after = await db().financialCorrection.findFirstOrThrow();
    expect(after.byDiscordId).not.toBe(OWNER_ID);
    expect(after.byName).toMatch(/^Ancien membre/);
    expect(after.sessionId).toBe(row.sessionId);
  });
});
