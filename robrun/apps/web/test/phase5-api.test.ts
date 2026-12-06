import { beforeEach, describe, expect, it } from 'vitest';
import {
  FINANCE_READER_PERMISSIONS,
  PERMISSION_DEFINITIONS,
  PERMISSION_KEYS,
  TREASURY_MANAGER_PERMISSIONS,
  TREASURY_PERMISSIONS,
  defaultTemplatePermissions,
} from '@robrun/core';
import {
  handleApplyTreasuryRoles,
  handleCancelEntry,
  handleCorrectEntry,
  handleCreateCategory,
  handleGetInitialization,
  handleGetTreasuryRoles,
  handleInitialize,
  handleListCategories,
  handleReconcile,
  handleRecordEntry,
  handleTreasuryLedger,
  handleTreasurySummary,
  handleUpdateCategory,
} from '@/server/handlers/treasury';
import { handleClanFinance, handleFinanceLeaderboard } from '@/server/handlers/finance';
import { visibleRoutes } from '@/lib/routes';
import { testPrisma } from '../../../test-support/db';
import { C, request } from './phase3-helpers';
import {
  CAPITAINE,
  DAY,
  OFFICIER,
  RECRUE,
  ago,
  call,
  contrib,
  entry,
  founderSession,
  initCaisse,
  iso,
  member,
  newKey,
  person,
  setupTreasury,
  type Ctx,
  type LoginResult,
} from './phase5-helpers';

/**
 * PHASE 5 — API de la banque : authentification, permissions INDÉPENDANTES, CSRF/origine, validation stricte, redaction des
 * données individuelles, rôles Capitaine/Officier/Recrue, attribution explicite des droits. Faux Discord + PostgreSQL réel.
 */
let c: Ctx;
const env = () => c.env;
const now = () => c.env.deps.now();
const d = () => c.env.deps;

const ONLY = {
  VIEW: '730000000000000001',
  HISTORY: '730000000000000002',
  CREATE: '730000000000000003',
  CORRECT: '730000000000000004',
  CORRECT_HISTORY: '730000000000000005',
  RECONCILE: '730000000000000006',
  HISTORY_MEMBERS: '730000000000000007', // treasury.history.view + contributions.view
  HISTORY_DETAILS: '730000000000000008', // treasury.history.view + contributions.view + contributions.history.view
} as const;
const GRANTS: Record<string, readonly string[]> = {
  [ONLY.VIEW]: ['treasury.view'],
  [ONLY.HISTORY]: ['treasury.history.view'],
  [ONLY.CREATE]: ['treasury.create'],
  [ONLY.CORRECT]: ['treasury.correct'],
  [ONLY.CORRECT_HISTORY]: ['treasury.correct', 'treasury.history.view'],
  [ONLY.RECONCILE]: ['treasury.reconcile'],
  [ONLY.HISTORY_MEMBERS]: ['treasury.history.view', 'contributions.view'],
  [ONLY.HISTORY_DETAILS]: ['treasury.history.view', 'contributions.view', 'contributions.history.view'],
};

beforeEach(async () => {
  c = await setupTreasury();
  let pos = 60;
  for (const [id, perms] of Object.entries(GRANTS)) {
    c.env.fake.addRole(id, `Droit ${id.slice(-2)}`, pos);
    await testPrisma().discordRole.create({ data: { id, name: `Droit ${id.slice(-2)}`, position: pos++ } });
    await testPrisma().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
});

type S = LoginResult | null;
const opts = (s: S, extra: Parameters<typeof request>[1] = {}) => ({ ...(s ? call(s) : {}), ...extra });
const api = {
  summary: (s: S, qs = '') => handleTreasurySummary(d(), request(`/api/treasury/summary${qs}`, opts(s))),
  ledger: (s: S, qs = '') => handleTreasuryLedger(d(), request(`/api/treasury/ledger${qs}`, opts(s))),
  categories: (s: S, qs = '') => handleListCategories(d(), request(`/api/treasury/categories${qs}`, opts(s))),
  createCategory: (s: S, body: unknown) =>
    handleCreateCategory(d(), request('/api/treasury/categories', opts(s, { method: 'POST', body }))),
  updateCategory: (s: S, id: string, body: unknown) =>
    handleUpdateCategory(d(), request(`/api/treasury/categories/${id}`, opts(s, { method: 'PATCH', body })), id),
  record: (s: S, body: Record<string, unknown> = {}, extra: Parameters<typeof request>[1] = {}) =>
    handleRecordEntry(
      d(),
      request(
        '/api/treasury/entries',
        opts(s, {
          method: 'POST',
          body: {
            kind: 'EXPENSE',
            categoryId: 'tcat-armes',
            amount: '1000',
            occurredAt: iso(ago(c, DAY)),
            idempotencyKey: newKey(),
            ...body,
          },
          ...extra,
        }),
      ),
    ),
  correct: (s: S, id: string, body: unknown) =>
    handleCorrectEntry(d(), request(`/api/treasury/entries/${id}/correct`, opts(s, { method: 'POST', body })), id),
  cancel: (s: S, id: string, body: unknown) =>
    handleCancelEntry(d(), request(`/api/treasury/entries/${id}/cancel`, opts(s, { method: 'POST', body })), id),
  getInit: (s: S) => handleGetInitialization(d(), request('/api/treasury/initialization', opts(s))),
  init: (s: S, body: Record<string, unknown> = {}, extra: Parameters<typeof request>[1] = {}) =>
    handleInitialize(
      d(),
      request(
        '/api/treasury/initialization',
        opts(s, {
          method: 'POST',
          body: {
            confirm: true,
            amount: '50000',
            effectiveAt: iso(ago(c, 10 * DAY)),
            note: 'lu dans le jeu',
            idempotencyKey: newKey(),
            ...body,
          },
          ...extra,
        }),
      ),
    ),
  reconcile: (s: S, body: Record<string, unknown>) =>
    handleReconcile(d(), request('/api/treasury/reconcile', opts(s, { method: 'POST', body }))),
  getRoles: (s: S) => handleGetTreasuryRoles(d(), request('/api/admin/treasury-roles', opts(s))),
  applyRoles: (s: S, body: unknown = { confirm: true }) =>
    handleApplyTreasuryRoles(d(), request('/api/admin/treasury-roles', opts(s, { method: 'POST', body }))),
};
const j = async <T = Record<string, unknown>>(r: Response) => (await r.json()) as T;
const as = async (name: string, roles: string[]) => (await member(env(), name, roles)).session;

describe('authentification et absence de droit', () => {
  it('sans session : 401 partout', async () => {
    const calls = [
      api.summary(null),
      api.ledger(null),
      api.categories(null),
      api.createCategory(null, { name: 'Test', direction: 'OUT' }),
      api.updateCategory(null, 'tcat-armes', { active: false }),
      api.record(null),
      api.correct(null, 'abc', { expectedVersion: 1, reason: 'raison valable' }),
      api.cancel(null, 'abc', { expectedVersion: 1, reason: 'raison valable' }),
      api.getInit(null),
      api.init(null),
      api.reconcile(null, { declaredAmount: '1', dryRun: true }),
      api.getRoles(null),
      api.applyRoles(null),
    ];
    for (const r of await Promise.all(calls)) expect(r.status).toBe(401);
  });

  it('membre sans aucun droit de trésorerie : 403 partout, aucune donnée', async () => {
    await initCaisse(c, '50000', ago(c, 10 * DAY));
    const e = await entry(c, 'EXPENSE', '100', ago(c, DAY));
    const nobody = await as('sansdroit', [C.MEMBRE]);
    const rs = [
      api.summary(nobody),
      api.ledger(nobody),
      api.categories(nobody),
      api.createCategory(nobody, { name: 'Test', direction: 'OUT' }),
      api.updateCategory(nobody, 'tcat-armes', { active: false }),
      api.record(nobody),
      api.correct(nobody, e.id, { expectedVersion: 1, reason: 'raison valable', amount: '5' }),
      api.cancel(nobody, e.id, { expectedVersion: 1, reason: 'raison valable' }),
      api.getInit(nobody),
      api.init(nobody),
      api.reconcile(nobody, { declaredAmount: '1', dryRun: true }),
      api.getRoles(nobody),
      api.applyRoles(nobody),
    ];
    for (const r of await Promise.all(rs)) {
      expect(r.status).toBe(403);
      expect(JSON.stringify(await j(r))).not.toMatch(/50000|balance/);
    }
  });
});

describe('permissions indépendantes (une seule à la fois)', () => {
  beforeEach(async () => {
    await initCaisse(c, '50000', ago(c, 10 * DAY));
  });

  it('treasury.view : solde et statistiques, mais PAS l’historique, ni l’écriture, ni le rapprochement', async () => {
    const s = await as('voit', [ONLY.VIEW]);
    const res = await api.summary(s);
    expect(res.status).toBe(200);
    expect(await j(res)).toMatchObject({
      initialized: true,
      balance: '50000',
      capabilities: { canViewHistory: false, canCreate: false, canCorrect: false, canReconcile: false },
    });
    expect((await api.ledger(s)).status).toBe(403);
    expect((await api.record(s)).status).toBe(403);
    expect((await api.getInit(s)).status).toBe(403);
    expect((await api.reconcile(s, { declaredAmount: '1', dryRun: true })).status).toBe(403);
    expect((await api.categories(s)).status).toBe(200); // lecture des catégories actives
    expect((await api.categories(s, '?all=1')).status).toBe(403);
  });

  it('treasury.history.view seule : historique oui, solde non', async () => {
    const s = await as('histo', [ONLY.HISTORY]);
    expect((await api.ledger(s)).status).toBe(200);
    expect((await api.summary(s)).status).toBe(403);
    expect((await api.record(s)).status).toBe(403);
  });

  it('treasury.create seule : enregistrer oui ; ni solde, ni historique, ni correction', async () => {
    const s = await as('crée', [ONLY.CREATE]);
    const res = await api.record(s);
    expect(res.status).toBe(201);
    expect((await api.summary(s)).status).toBe(403);
    expect((await api.ledger(s)).status).toBe(403);
    const created = (await j<{ entry: { id: string } }>(res)).entry;
    expect((await api.cancel(s, created.id, { expectedVersion: 1, reason: 'je triche' })).status).toBe(403);
  });

  it('treasury.correct exige AUSSI treasury.history.view (on ne corrige pas ce qu’on ne peut pas voir)', async () => {
    const e = await entry(c, 'EXPENSE', '100', ago(c, DAY));
    const only = await as('corrige', [ONLY.CORRECT]);
    expect((await api.correct(only, e.id, { expectedVersion: e.version, amount: '5', reason: 'raison valable' })).status).toBe(403);
    expect((await api.cancel(only, e.id, { expectedVersion: e.version, reason: 'raison valable' })).status).toBe(403);
    const both = await as('corrige2', [ONLY.CORRECT_HISTORY]);
    expect((await api.correct(both, e.id, { expectedVersion: e.version, amount: '5', reason: 'raison valable' })).status).toBe(200);
  });

  it('treasury.reconcile seule : initialisation, rapprochement et catégories ; ni solde ni historique', async () => {
    const s = await as('rapproche', [ONLY.RECONCILE]);
    expect((await api.getInit(s)).status).toBe(200);
    expect((await api.categories(s, '?all=1')).status).toBe(200);
    expect((await api.createCategory(s, { name: 'Drones', direction: 'OUT' })).status).toBe(201);
    expect((await api.reconcile(s, { declaredAmount: '50500', dryRun: true })).status).toBe(200);
    expect((await api.summary(s)).status).toBe(403);
    expect((await api.ledger(s)).status).toBe(403);
    expect((await api.record(s)).status).toBe(403);
  });
});

describe('Capitaine, Officier, Recrue (rôles réels) et fondateur', () => {
  beforeEach(async () => {
    await initCaisse(c, '50000', ago(c, 10 * DAY));
  });

  it.each([
    ['Capitaine', CAPITAINE],
    ['Officier', OFFICIER],
  ])(
    '%s : consulte, lit l’historique, enregistre, corrige et annule ; n’initialise ni ne rapproche, ne gère pas les catégories',
    async (_n, role) => {
      const s = await as(`m${role.slice(-4)}`, [role]);
      expect((await api.summary(s)).status).toBe(200);
      expect((await api.ledger(s)).status).toBe(200);
      const rec = await api.record(s, { amount: '300' });
      expect(rec.status).toBe(201);
      const id = (await j<{ entry: { id: string; version: number } }>(rec)).entry;
      expect((await api.correct(s, id.id, { expectedVersion: id.version, amount: '400', reason: 'erreur de saisie' })).status).toBe(200);
      expect((await api.cancel(s, id.id, { expectedVersion: id.version + 1, reason: 'saisie en double' })).status).toBe(200);
      expect((await api.init(s)).status).toBe(403);
      expect((await api.reconcile(s, { declaredAmount: '1', dryRun: true })).status).toBe(403);
      expect((await api.createCategory(s, { name: 'Drones', direction: 'OUT' })).status).toBe(403);
      expect((await api.categories(s, '?all=1')).status).toBe(403);
      expect((await api.getInit(s)).status).toBe(403);
    },
  );

  it('Recrue : AUCUN accès à la banque (même en lecture) ; elle garde sa lecture seule des finances des joueurs', async () => {
    const s = await as('recrue', [RECRUE]);
    for (const r of await Promise.all([
      api.summary(s),
      api.ledger(s),
      api.categories(s),
      api.record(s),
      api.getInit(s),
      api.reconcile(s, { declaredAmount: '1', dryRun: true }),
    ]))
      expect(r.status).toBe(403);
    expect((await handleClanFinance(d(), request('/api/finance/dashboard', call(s)))).status).toBe(200);
    expect((await handleFinanceLeaderboard(d(), request('/api/finance/leaderboard', call(s)))).status).toBe(200);
    expect(visibleRoutes(new Set(FINANCE_READER_PERMISSIONS)).map((r) => r.href)).not.toContain('/banque');
    for (const k of TREASURY_PERMISSIONS) expect(FINANCE_READER_PERMISSIONS).not.toContain(k);
    const stored = (await testPrisma().rolePermission.findMany({ where: { roleId: RECRUE } })).map((p) => p.permission);
    for (const k of TREASURY_PERMISSIONS) expect(stored).not.toContain(k);
  });

  it('fondateur (administrateur principal) : tout, y compris initialisation et rapprochement', async () => {
    const f = await founderSession(c);
    expect((await api.summary(f)).status).toBe(200);
    expect((await api.getInit(f)).status).toBe(200);
    expect((await api.reconcile(f, { declaredAmount: '50500', dryRun: true })).status).toBe(200);
    const cats = await j<{ categories: { id: string }[] }>(await api.categories(f, '?all=1'));
    expect(cats.categories.length).toBeGreaterThanOrEqual(8);
  });

  it('la route /banque n’est visible qu’avec treasury.view', () => {
    expect(visibleRoutes(new Set(['treasury.view'])).map((r) => r.href)).toContain('/banque');
    expect(visibleRoutes(new Set(['treasury.create', 'treasury.history.view'])).map((r) => r.href)).not.toContain('/banque');
  });
});

describe('historique : données individuelles masquées selon les droits', () => {
  it('sans contributions.view : pas de nom de joueur ; sans contributions.history.view : ni commentaire ni auteur des contributions', async () => {
    await initCaisse(c, '1000', ago(c, 10 * DAY));
    const alice = await person(c, 'alicia', []);
    const { recordContribution } = await import('@robrun/core');
    await recordContribution(d().prisma, {
      actor: { discordId: '830000000000555501', username: 'capitaine' },
      memberDiscordId: alice.id,
      kind: 'CONTRIBUTION',
      input: { amount: '500', contributedAt: ago(c, DAY), comment: 'secret-commentaire' },
      idempotencyKey: newKey(),
      now: now(),
    });
    await entry(c, 'EXPENSE', '10', ago(c, DAY));

    const bare = await j<{
      lines: { source: string; memberName: string | null; comment: string | null; recordedBy: string | null; label: string }[];
    }>(await api.ledger(await as('h1', [ONLY.HISTORY])));
    const bareContrib = bare.lines.find((l) => l.source === 'contribution')!;
    expect(bareContrib).toMatchObject({ memberName: null, comment: null, recordedBy: null, label: 'Argent rapporté par un joueur' });
    expect(JSON.stringify(bare)).not.toMatch(/alicia|secret-commentaire/);

    const members = await j<typeof bare>(await api.ledger(await as('h2', [ONLY.HISTORY_MEMBERS])));
    expect(members.lines.find((l) => l.source === 'contribution')).toMatchObject({ memberName: 'alicia', comment: null, recordedBy: null });

    const details = await j<typeof bare>(await api.ledger(await as('h3', [ONLY.HISTORY_DETAILS])));
    expect(details.lines.find((l) => l.source === 'contribution')).toMatchObject({
      memberName: 'alicia',
      comment: 'secret-commentaire',
      recordedBy: 'capitaine',
    });
  });

  it('la recherche ne permet PAS de deviner un nom ou un commentaire masqué', async () => {
    await initCaisse(c, '1000', ago(c, 10 * DAY));
    const alice = await person(c, 'zorglub', []);
    await contrib(c, alice.id, 'CONTRIBUTION', '500', ago(c, DAY));
    const bare = await j<{ total: number; lines: unknown[] }>(await api.ledger(await as('h1', [ONLY.HISTORY]), '?q=zorglub'));
    expect(bare.lines).toHaveLength(0);
    const members = await j<{ lines: unknown[] }>(await api.ledger(await as('h2', [ONLY.HISTORY_MEMBERS]), '?q=zorglub'));
    expect(members.lines).toHaveLength(1);
  });

  it('filtres : période, source, sens, catégorie, état, recherche, pagination ; contrôles de paramètres', async () => {
    await initCaisse(c, '1000', ago(c, 30 * DAY));
    const alice = await person(c, 'alicia', []);
    await contrib(c, alice.id, 'CONTRIBUTION', '500', ago(c, DAY));
    const e = await entry(c, 'EXPENSE', '10', ago(c, 2 * DAY), 'tcat-armes');
    await entry(c, 'INCOME', '20', ago(c, 3 * DAY), 'tcat-recettes');
    const s = await as('hf', [ONLY.HISTORY_DETAILS]);
    const count = async (qs: string) => (await j<{ total: number }>(await api.ledger(s, qs))).total;
    expect(await count('')).toBe(3);
    expect(await count('?source=collective')).toBe(2);
    expect(await count('?source=contributions')).toBe(1);
    expect(await count('?direction=OUT')).toBe(1);
    expect(await count('?categoryId=tcat-armes')).toBe(1);
    expect(await count('?q=armes')).toBe(1);
    expect(await count('?period=today')).toBe(0);
    expect(await count('?status=cancelled')).toBe(0);
    const page = await j<{ lines: unknown[]; hasMore: boolean }>(await api.ledger(s, '?pageSize=2&page=1'));
    expect(page.lines).toHaveLength(2);
    expect(page.hasMore).toBe(true);
    for (const bad of ['?pageSize=500', '?page=0', '?source=nimporte', '?direction=SIDEWAYS', '?inconnu=1', '?categoryId=a b!'])
      expect((await api.ledger(s, bad)).status, bad).toBe(400);
    void e;
  });
});

describe('initialisation, catégories et opérations : protections', () => {
  it('l’initialisation exige une confirmation explicite, un montant entier, une date valide et une note ; refus du flottant JSON', async () => {
    const f = await founderSession(c);
    expect((await api.init(f, { confirm: false })).status).toBe(422);
    for (const body of [
      { amount: 100 },
      { amount: '-1' },
      { amount: '1.5' },
      { effectiveAt: 'demain' },
      { note: '' },
      { idempotencyKey: 'court' },
    ]) {
      expect([400, 422], JSON.stringify(body)).toContain((await api.init(f, body)).status);
    }
    expect(await testPrisma().treasuryInitialization.count()).toBe(0);
    const ok = await api.init(f);
    expect(ok.status).toBe(201);
    expect((await j<{ initialization: { amount: string } }>(ok)).initialization.amount).toBe('50000');
    const state = await j<{ current: { amount: string }; initializations: unknown[] }>(await api.getInit(f));
    expect(state.current.amount).toBe('50000');
  });

  it('CSRF, origine, JSON et schéma strict : exigés ; aucun champ de gestion injectable', async () => {
    await initCaisse(c, '1000', ago(c, 10 * DAY));
    const cap = await as('cap', [CAPITAINE]);
    expect((await api.record(cap, {}, { csrf: 'faux' })).status).toBe(403);
    expect((await api.record(cap, {}, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await api.record(cap, {}, { contentType: 'text/plain' })).status).toBeGreaterThanOrEqual(400);
    for (const extra of [
      { recordedBy: 'x' },
      { status: 'CANCELLED' },
      { source: 'discord' },
      { kind: 'ADJUSTMENT' },
      { version: 9 },
      { originalAmount: '1' },
      { amount: 1000 },
    ])
      expect((await api.record(cap, extra)).status, JSON.stringify(extra)).toBe(400);
    expect(await testPrisma().treasuryEntry.count()).toBe(0);
  });

  it('aucune opération de type régularisation n’est créable par l’API d’enregistrement', async () => {
    await initCaisse(c, '1000', ago(c, 10 * DAY));
    const f = await founderSession(c);
    expect((await api.record(f, { kind: 'ADJUSTMENT' })).status).toBe(400);
  });

  it('opération enregistrée via l’API : attribuée à l’auteur de la session (jamais au corps de la requête), canal « site »', async () => {
    await initCaisse(c, '1000', ago(c, 10 * DAY));
    const cap = await member(env(), 'capitaine-api', [CAPITAINE]);
    const res = await api.record(cap.session, { amount: '250', categoryId: 'tcat-munitions' });
    expect(res.status).toBe(201);
    const row = await testPrisma().treasuryEntry.findFirstOrThrow();
    expect(row).toMatchObject({
      recordedByDiscordId: cap.id,
      recordedByName: 'capitaine-api',
      source: 'site',
      kind: 'EXPENSE',
      direction: 'OUT',
    });
    expect(row.amount.toFixed(0)).toBe('250');
  });

  it('caisse non initialisée : 409 explicite pour l’écriture et le rapprochement', async () => {
    const cap = await as('cap', [CAPITAINE]);
    const res = await api.record(cap);
    expect(res.status).toBe(409);
    expect((await j<{ erreur: string }>(res)).erreur).toBe('caisse_non_initialisee');
    const f = await founderSession(c);
    expect((await api.reconcile(f, { declaredAmount: '5', dryRun: true })).status).toBe(409);
  });

  it('rejouer la même requête (même clé) : 200 + duplicate, une seule opération ; clé réutilisée avec d’autres données : 409', async () => {
    await initCaisse(c, '1000', ago(c, 10 * DAY));
    const cap = await as('cap', [CAPITAINE]);
    const body = { idempotencyKey: newKey(), occurredAt: iso(ago(c, DAY)) };
    expect((await api.record(cap, body)).status).toBe(201);
    const again = await api.record(cap, body);
    expect(again.status).toBe(200);
    expect((await j<{ duplicate: boolean }>(again)).duplicate).toBe(true);
    expect((await api.record(cap, { ...body, amount: '1001' })).status).toBe(409);
    expect(await testPrisma().treasuryEntry.count()).toBe(1);
  });

  it('catégories : création, doublon (409), renommage, désactivation ; une catégorie désactivée n’est plus proposée mais l’historique la garde', async () => {
    await initCaisse(c, '1000', ago(c, 10 * DAY));
    const f = await founderSession(c);
    const made = await api.createCategory(f, { name: 'Drones', direction: 'OUT' });
    expect(made.status).toBe(201);
    const cat = (await j<{ category: { id: string } }>(made)).category;
    expect((await api.createCategory(f, { name: 'drones', direction: 'OUT' })).status).toBe(409);
    expect((await api.createCategory(f, { name: 'x', direction: 'OUT' })).status).toBe(422);
    expect((await api.createCategory(f, { name: 'Valide', direction: 'LATERAL' })).status).toBe(400);
    const cap = await as('cap', [CAPITAINE]);
    const rec = await api.record(cap, { categoryId: cat.id });
    expect(rec.status).toBe(201);
    expect((await api.updateCategory(f, cat.id, { active: false })).status).toBe(200);
    const active = await j<{ categories: { id: string }[] }>(await api.categories(cap));
    expect(active.categories.map((x) => x.id)).not.toContain(cat.id);
    expect((await api.record(cap, { categoryId: cat.id })).status).toBe(422);
    const ledger = await j<{ lines: { categoryName: string | null }[] }>(await api.ledger(cap));
    expect(ledger.lines.map((l) => l.categoryName)).toContain('Drones');
  });

  it('correction / annulation : motif obligatoire, version vérifiée, conflit 409 avec l’état courant', async () => {
    await initCaisse(c, '1000', ago(c, 10 * DAY));
    const e = await entry(c, 'EXPENSE', '100', ago(c, DAY));
    const cap = await as('cap', [CAPITAINE]);
    expect((await api.correct(cap, e.id, { expectedVersion: e.version, amount: '50', reason: '' })).status).toBe(422);
    const stale = await api.correct(cap, e.id, { expectedVersion: 7, amount: '50', reason: 'version périmée' });
    expect(stale.status).toBe(409);
    expect((await j<{ erreur: string; current: { version: number } }>(stale)).erreur).toBe('conflit_version');
    expect((await api.correct(cap, 'inexistant-x', { expectedVersion: 1, amount: '50', reason: 'raison valable' })).status).toBe(404);
    expect((await api.cancel(cap, e.id, { expectedVersion: e.version, reason: 'doublon avéré' })).status).toBe(200);
    expect((await api.cancel(cap, e.id, { expectedVersion: e.version + 1, reason: 'encore' })).status).toBe(409);
  });
});

describe('rapprochement via l’API', () => {
  it('aperçu sans écriture, constat, régularisation avec motif, confirmation obligatoire, solde périmé', async () => {
    await initCaisse(c, '10000', ago(c, 10 * DAY));
    const f = await founderSession(c);
    const preview = await j<{ preview: { computed: string; gap: string; direction: string } }>(
      await api.reconcile(f, { declaredAmount: '10400', dryRun: true }),
    );
    expect(preview.preview).toMatchObject({ computed: '10000', gap: '400', direction: 'game_higher' });
    expect(await testPrisma().treasuryReconciliation.count()).toBe(0);

    const base = { declaredAmount: '10400', expectedComputed: '10000', idempotencyKey: newKey() };
    expect((await api.reconcile(f, { ...base, regularize: true, reason: 'butin non saisi' })).status).toBe(422); // confirmation absente
    expect((await api.reconcile(f, { ...base, confirm: true, regularize: true })).status).toBe(422); // motif absent
    expect((await api.reconcile(f, { ...base, confirm: true, regularize: true, reason: 'ok' })).status).toBe(422); // motif trop court
    const stale = await api.reconcile(f, { ...base, expectedComputed: '9000', confirm: true, regularize: true, reason: 'butin non saisi' });
    expect(stale.status).toBe(409);
    expect((await j<{ erreur: string }>(stale)).erreur).toBe('solde_modifie');
    expect(await testPrisma().treasuryEntry.count()).toBe(0);

    const ok = await api.reconcile(f, { ...base, confirm: true, regularize: true, reason: 'butin non saisi' });
    expect(ok.status).toBe(201);
    expect(await j<{ summary?: unknown }>(await api.summary(f))).toMatchObject({ balance: '10400' });
    const none = await api.reconcile(f, {
      declaredAmount: '10400',
      expectedComputed: '10400',
      confirm: true,
      regularize: true,
      reason: 'sans écart',
      idempotencyKey: newKey(),
    });
    expect(none.status).toBe(409);
    expect((await j<{ erreur: string }>(none)).erreur).toBe('aucun_ecart');
  });

  it('régularisation visible dans l’historique, distincte, non modifiable via l’API', async () => {
    await initCaisse(c, '10000', ago(c, 10 * DAY));
    const f = await founderSession(c);
    await api.reconcile(f, {
      declaredAmount: '9000',
      expectedComputed: '10000',
      confirm: true,
      regularize: true,
      reason: 'dépense non saisie',
      idempotencyKey: newKey(),
    });
    const ledger = await j<{
      lines: { kind: string; id?: string; refId: string; version: number; editable: boolean; comment: string | null }[];
    }>(await api.ledger(f));
    const adj = ledger.lines.find((l) => l.kind === 'adjustment')!;
    expect(adj).toMatchObject({ editable: false, comment: 'dépense non saisie' });
    const res = await api.correct(f, adj.refId, { expectedVersion: adj.version, amount: '1', reason: 'tentative de retouche' });
    expect(res.status).toBe(409);
    expect((await j<{ erreur: string }>(res)).erreur).toBe('regularisation_immuable');
  });
});

describe('attribution explicite des droits de trésorerie (modèles)', () => {
  it('le catalogue compte 5 permissions de trésorerie, toutes sensibles ; le modèle Fondateur d’origine ne les contient pas encore, Capitaine/Officier non plus', () => {
    expect(TREASURY_PERMISSIONS).toEqual([
      'treasury.view',
      'treasury.history.view',
      'treasury.create',
      'treasury.correct',
      'treasury.reconcile',
    ]);
    for (const k of TREASURY_PERMISSIONS) {
      expect(PERMISSION_KEYS).toContain(k);
      expect(PERMISSION_DEFINITIONS.find((p) => p.key === k)?.sensitive, k).toBe(true);
    }
    for (const k of TREASURY_MANAGER_PERMISSIONS) expect(TREASURY_PERMISSIONS).toContain(k);
    expect(TREASURY_MANAGER_PERMISSIONS).not.toContain('treasury.reconcile');
    for (const k of TREASURY_PERMISSIONS) expect(defaultTemplatePermissions('capitaine')).not.toContain(k);
  });

  it('rien n’est appliqué sans confirmation ; après confirmation : Capitaine et Officier reçoivent 4 droits, le modèle Fondateur 5, la Recrue RIEN', async () => {
    const c2 = await setupTreasury({ grantManagers: false });
    c = c2;
    // Situation réelle : le modèle Fondateur a déjà été enregistré avant la phase 5 (sans les droits de trésorerie).
    await testPrisma().permissionTemplate.create({
      data: { key: 'fondateur', permissions: PERMISSION_KEYS.filter((k) => !k.startsWith('treasury.')), version: 3 },
    });
    const fond = await as('fondateur-role', [C.FONDATEUR]);
    const before = await j<{
      state: { roles: { id: string; missing: string[] }[]; founderTemplate: { missing: string[] }; recruitHolds: string[] };
    }>(await api.getRoles(fond));
    expect(before.state.roles.map((r) => r.missing.length)).toEqual([4, 4]);
    expect(before.state.founderTemplate.missing.length).toBe(5);
    expect(before.state.recruitHolds).toEqual([]);

    expect((await api.applyRoles(fond, { confirm: false })).status).toBe(422);
    expect((await api.applyRoles(fond, {})).status).toBe(400);
    expect(await testPrisma().rolePermission.count({ where: { permission: { startsWith: 'treasury.' } } })).toBe(
      // seuls les rôles de test C.FONDATEUR (tout le catalogue) portent déjà ces droits
      TREASURY_PERMISSIONS.length,
    );

    const res = await api.applyRoles(fond, { confirm: true });
    expect(res.status).toBe(200);
    const body = await j<{
      result: { roles: { status: string; added: string[] }[]; founderTemplate: string };
      state: { roles: { missing: string[] }[]; founderTemplate: { missing: string[] } };
    }>(res);
    expect(body.result.roles.map((r) => r.status)).toEqual(['applied', 'applied']);
    expect(body.result.founderTemplate).toBe('updated');
    expect(body.state.roles.every((r) => r.missing.length === 0)).toBe(true);
    expect(body.state.founderTemplate.missing).toEqual([]);

    const held = async (roleId: string) =>
      (await testPrisma().rolePermission.findMany({ where: { roleId } }))
        .map((p) => p.permission)
        .filter((p) => p.startsWith('treasury.'))
        .sort();
    expect(await held(CAPITAINE)).toEqual([...TREASURY_MANAGER_PERMISSIONS].sort());
    expect(await held(OFFICIER)).toEqual([...TREASURY_MANAGER_PERMISSIONS].sort());
    expect(await held(RECRUE)).toEqual([]);
    const tpl = await testPrisma().permissionTemplate.findUniqueOrThrow({ where: { key: 'fondateur' } });
    for (const k of TREASURY_PERMISSIONS) expect(tpl.permissions).toContain(k);

    // Idempotent : une seconde application n'ajoute rien.
    const again = await j<{ result: { roles: { status: string }[]; founderTemplate: string } }>(
      await api.applyRoles(fond, { confirm: true }),
    );
    expect(again.result.roles.map((r) => r.status)).toEqual(['unchanged', 'unchanged']);
    expect(again.result.founderTemplate).toBe('unchanged');
    expect(await testPrisma().auditLog.count({ where: { action: 'treasury_role.applied' } })).toBeGreaterThanOrEqual(2);
  });

  it('un capitaine qui a reçu les droits peut ensuite utiliser la banque ; la Recrue reste lecture seule', async () => {
    c = await setupTreasury({ grantManagers: false });
    await initCaisse(c, '1000', ago(c, 10 * DAY));
    const cap = await as('cap', [CAPITAINE]);
    expect((await api.summary(cap)).status).toBe(403); // pas encore accordé
    const fond = await as('fondateur-role', [C.FONDATEUR]);
    expect((await api.applyRoles(fond)).status).toBe(200);
    expect((await api.summary(cap)).status).toBe(200); // droits recalculés à chaque requête
    const recrue = await as('recrue', [RECRUE]);
    expect((await api.summary(recrue)).status).toBe(403);
  });

  it('seul un administrateur de permissions peut appliquer ; un capitaine ne le peut pas', async () => {
    const cap = await as('cap', [CAPITAINE]);
    expect((await api.applyRoles(cap)).status).toBe(403);
    expect((await api.getRoles(cap)).status).toBe(403);
  });

  it('Discord injoignable : 503, rien n’est modifié', async () => {
    c = await setupTreasury({ grantManagers: false });
    const fond = await as('fondateur-role', [C.FONDATEUR]);
    c.env.fake.down = true;
    const res = await api.applyRoles(fond);
    c.env.fake.down = false;
    expect(res.status).toBe(503);
    expect(await testPrisma().rolePermission.count({ where: { roleId: CAPITAINE } })).toBeLessThanOrEqual(
      FINANCE_READER_PERMISSIONS.length + 10,
    );
    const held = (await testPrisma().rolePermission.findMany({ where: { roleId: CAPITAINE } })).map((p) => p.permission);
    for (const k of TREASURY_PERMISSIONS) expect(held).not.toContain(k);
  });

  it('si la Recrue porte à tort un droit de trésorerie, le constat le signale (sans le retirer en silence)', async () => {
    c = await setupTreasury({ grantManagers: false });
    await testPrisma().rolePermission.create({ data: { roleId: RECRUE, permission: 'treasury.view' } });
    const fond = await as('fondateur-role', [C.FONDATEUR]);
    const st = await j<{ state: { recruitHolds: string[] } }>(await api.getRoles(fond));
    expect(st.state.recruitHolds).toEqual(['treasury.view']);
    await api.applyRoles(fond);
    expect((await testPrisma().rolePermission.findMany({ where: { roleId: RECRUE } })).map((p) => p.permission)).toContain('treasury.view');
  });
});
