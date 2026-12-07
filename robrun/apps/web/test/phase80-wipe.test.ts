import { beforeEach, describe, expect, it } from 'vitest';
import {
  approveWipe,
  cancelContribution,
  computeBalance,
  computeSessionStats,
  getActiveSession,
  initializeTreasury,
  previewWipe,
  recordContribution,
  recordTreasuryEntry,
  requestWipe,
  resolveWipeWithout,
  type WipeActor,
} from '@robrun/core';
import {
  handleCompareSessions,
  handleGetSession,
  handleGetWipe,
  handleListSessions,
  handleRequestWipe,
  handleResolveWipe,
} from '@/server/handlers/sessions';
import { visibleRoutes } from '@/lib/routes';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, ROLE_ADMIN, ROLE_MEMBER, login, request, seedMembers, setup, type Env, type LoginResult } from './helpers';
import { member, newKey } from './phase3-helpers';

/**
 * PHASE 8.0 — Sessions de jeu et Wipe : règle des deux administrateurs principaux (site ET base), aperçu/empreinte, motif et mot WIPE
 * obligatoires, atomicité face aux écritures concurrentes, conservation intégrale, archives en lecture seule (triggers), droits.
 * Faux Discord + PostgreSQL réel ; AUCUN Wipe n'est lancé ailleurs que sur la base de test.
 */
const ADMIN2 = '900000000000000002';
const MEMBER_ID = '910000000000000001';
const DAY = 86_400_000;

let env: Env;
const db = () => testPrisma();
const prisma = () => env.deps.prisma;
const now = () => env.deps.now();
const actor = (id: string, name: string, principal = true): WipeActor => ({ discordId: id, username: name, isPrincipalAdmin: principal });
const A1 = () => actor(OWNER_ID, 'fondateur-un');
const A2 = () => actor(ADMIN2, 'fondateur-deux');
const terms = { reason: 'Le clan change de serveur', newName: 'Session 2', newServerName: 'EU-12', newServerId: 'srv-12' };
const CAP = { discordId: '830000000000555501', username: 'capitaine' };

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: `${OWNER_ID}, ${ADMIN2}` });
  seedMembers(env);
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur-un', roles: [] });
  env.fake.addMember({ id: ADMIN2, username: 'fondateur-deux', roles: [] });
  await db().user.create({ data: { discordId: MEMBER_ID, username: 'joueur', inGuild: true, roleIds: [], rolesVerifiedAt: now() } });
});

async function contribute(amount: string, kind: 'CONTRIBUTION' | 'EXPENSE' = 'CONTRIBUTION') {
  const r = await recordContribution(prisma(), {
    actor: CAP,
    memberDiscordId: MEMBER_ID,
    kind,
    input: { amount, contributedAt: new Date(now().getTime() - DAY), comment: null },
    idempotencyKey: newKey(),
    now: now(),
  });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.contribution;
}
async function fillSession() {
  await initializeTreasury(prisma(), {
    actor: CAP,
    amount: '5000',
    effectiveAt: new Date(now().getTime() - 5 * DAY),
    note: 'Montant lu dans le jeu',
    idempotencyKey: newKey(),
    now: now(),
  });
  await contribute('1000');
  await contribute('300', 'EXPENSE');
  const e = await recordTreasuryEntry(prisma(), {
    actor: CAP,
    kind: 'INCOME',
    categoryId: 'tcat-recettes',
    input: { amount: '700', occurredAt: new Date(now().getTime() - DAY), comment: null },
    idempotencyKey: newKey(),
    now: now(),
  });
  if (!e.ok) throw new Error(JSON.stringify(e));
}

async function propose(by = A1()) {
  const p = await previewWipe(prisma());
  const r = await requestWipe(prisma(), { actor: by, terms, confirmation: 'WIPE', fingerprint: p!.fingerprint, now: now() });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.request;
}
async function approve(id: string, by = A2()) {
  const p = await previewWipe(prisma());
  return approveWipe(prisma(), { actor: by, requestId: id, confirmation: 'WIPE', fingerprint: p!.fingerprint, now: now() });
}

describe('sessions — rattachement', () => {
  it('toute base a une session active et toute écriture y est rattachée par la base', async () => {
    const s = await getActiveSession(prisma());
    expect(s?.number).toBe(1);
    const c = await contribute('42');
    const row = await db().contribution.findUniqueOrThrow({ where: { id: c.id } });
    expect(row.sessionId).toBe(s!.id);
  });

  it('une seule session active à la fois (index unique partiel)', async () => {
    await expect(
      db().gameSession.create({ data: { number: 2, name: 'x', serverName: 'y', status: 'ACTIVE', startedAt: now() } }),
    ).rejects.toThrow();
  });
});

describe('Wipe — règles', () => {
  it('flux complet : 2 administrateurs, ancienne session archivée et intacte, nouvelle session à zéro', async () => {
    await fillSession();
    const old = (await getActiveSession(prisma()))!;
    const before = await computeBalance(prisma(), null, old.id);
    expect(before?.balance).toBe(5000n + 1000n - 300n + 700n);
    const req = await propose();
    expect(req.status).toBe('PENDING');
    // Rien n'a bougé tant que le second administrateur n'a pas validé.
    expect((await getActiveSession(prisma()))!.id).toBe(old.id);

    const r = await approve(req.id);
    expect(r.ok).toBe(true);
    const fresh = (await getActiveSession(prisma()))!;
    expect(fresh.id).not.toBe(old.id);
    expect(fresh.number).toBe(2);
    expect(fresh.serverName).toBe('EU-12');

    // Nouvelle session : tout à zéro, banque non initialisée.
    const zero = await computeSessionStats(prisma(), fresh.id);
    expect(zero).toMatchObject({ earned: '0', spent: '0', contributionCount: 0, collectiveIncome: '0', bankBalance: null });
    // Ancienne session : écritures conservées, solde inchangé, chiffres figés identiques.
    const after = await computeBalance(prisma(), null, old.id);
    expect(after?.balance).toBe(before?.balance);
    const archived = await db().gameSession.findUniqueOrThrow({ where: { id: old.id } });
    expect(archived.status).toBe('ARCHIVED');
    expect((archived.summary as { earned: string }).earned).toBe('1000');
    expect(await db().contribution.count({ where: { sessionId: old.id } })).toBe(2);
    expect(await db().treasuryEntry.count({ where: { sessionId: old.id } })).toBe(1);
    // Les nouvelles écritures vont dans la nouvelle session.
    const c = await contribute('10');
    expect((await db().contribution.findUniqueOrThrow({ where: { id: c.id } })).sessionId).toBe(fresh.id);
    expect(await db().contribution.count({ where: { sessionId: old.id } })).toBe(2);
  });

  it('le même administrateur ne peut pas valider sa propre demande (application ET base)', async () => {
    const req = await propose();
    const r = await approve(req.id, A1());
    expect(r).toMatchObject({ ok: false, code: 'same_admin' });
    // Base : même un UPDATE direct est refusé.
    await expect(
      db().wipeRequest.update({
        where: { id: req.id },
        data: { status: 'EXECUTED', resolvedById: OWNER_ID, resolvedByName: 'x', resolvedAt: now() },
      }),
    ).rejects.toThrow(/second administrateur/);
    await expect(db().gameSession.update({ where: { id: req.sessionId }, data: { status: 'ARCHIVED', endedAt: now() } })).rejects.toThrow(
      /Wipe/,
    );
    expect((await getActiveSession(prisma()))!.id).toBe(req.sessionId);
  });

  it('refuse sans mot WIPE, sans motif, sans nom ; un non-principal est refusé', async () => {
    const p = (await previewWipe(prisma()))!;
    const base = { actor: A1(), terms, confirmation: 'WIPE', fingerprint: p.fingerprint, now: now() };
    expect(await requestWipe(prisma(), { ...base, confirmation: 'wipe' })).toMatchObject({ ok: false, code: 'confirmation' });
    expect(await requestWipe(prisma(), { ...base, terms: { ...terms, reason: 'court' } })).toMatchObject({ ok: false, code: 'invalid' });
    expect(await requestWipe(prisma(), { ...base, terms: { ...terms, newServerName: '  ' } })).toMatchObject({
      ok: false,
      code: 'invalid',
    });
    expect(await requestWipe(prisma(), { ...base, actor: actor('777', 'x', false) })).toMatchObject({ ok: false, code: 'forbidden' });
    const req = await propose();
    expect(await approve(req.id, actor('777', 'x', false))).toMatchObject({ ok: false, code: 'forbidden' });
    expect(await approve(req.id, A2())).toMatchObject({ ok: true });
  });

  it('empreinte : une écriture entre l’aperçu et la demande/validation oblige à relire l’aperçu', async () => {
    await contribute('100');
    const stale = (await previewWipe(prisma()))!.fingerprint;
    await contribute('1');
    expect(await requestWipe(prisma(), { actor: A1(), terms, confirmation: 'WIPE', fingerprint: stale, now: now() })).toMatchObject({
      ok: false,
      code: 'preview_changed',
    });
    const req = await propose();
    await contribute('5');
    const r = await approveWipe(prisma(), { actor: A2(), requestId: req.id, confirmation: 'WIPE', fingerprint: stale, now: now() });
    expect(r).toMatchObject({ ok: false, code: 'preview_changed' });
    expect((await getActiveSession(prisma()))!.number).toBe(1);
  });

  it('une annulation de contribution change aussi l’empreinte', async () => {
    const c = await contribute('100');
    const f1 = (await previewWipe(prisma()))!.fingerprint;
    const r = await cancelContribution(prisma(), {
      actor: CAP,
      contributionId: c.id,
      expectedVersion: c.version,
      reason: 'saisie erronée',
      now: now(),
    });
    expect(r.ok).toBe(true);
    expect((await previewWipe(prisma()))!.fingerprint).not.toBe(f1);
  });

  it('une seule demande en attente ; refus par un autre, annulation par le demandeur', async () => {
    const req = await propose();
    const p = (await previewWipe(prisma()))!;
    expect(await requestWipe(prisma(), { actor: A2(), terms, confirmation: 'WIPE', fingerprint: p.fingerprint, now: now() })).toMatchObject(
      {
        ok: false,
        code: 'pending_exists',
      },
    );
    expect(await resolveWipeWithout(prisma(), { actor: A1(), requestId: req.id, outcome: 'REFUSED', now: now() })).toMatchObject({
      ok: false,
      code: 'same_admin',
    });
    expect(await resolveWipeWithout(prisma(), { actor: A1(), requestId: req.id, outcome: 'CANCELLED', now: now() })).toMatchObject({
      ok: true,
    });
    const again = await resolveWipeWithout(prisma(), { actor: A2(), requestId: req.id, outcome: 'REFUSED', now: now() });
    expect(again).toMatchObject({ ok: false, code: 'not_pending' });
    // Une nouvelle demande est de nouveau possible, refusée par l'autre administrateur.
    const second = await propose(A1());
    expect(
      await resolveWipeWithout(prisma(), { actor: A2(), requestId: second.id, outcome: 'REFUSED', note: 'pas maintenant', now: now() }),
    ).toMatchObject({ ok: true });
    expect((await getActiveSession(prisma()))!.number).toBe(1);
  });

  it('une demande expirée ne peut plus être validée', async () => {
    const req = await propose();
    const late = new Date(now().getTime() + 25 * 3600_000);
    const p = (await previewWipe(prisma()))!;
    const r = await approveWipe(prisma(), { actor: A2(), requestId: req.id, confirmation: 'WIPE', fingerprint: p.fingerprint, now: late });
    expect(r).toMatchObject({ ok: false, code: 'expired' });
    expect((await db().wipeRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('EXPIRED');
  });

  it('demandes simultanées : une seule est créée ; validations simultanées : un seul Wipe', async () => {
    const p = (await previewWipe(prisma()))!;
    const asks = await Promise.all(
      [A1(), A2(), A1(), A2()].map((a) =>
        requestWipe(prisma(), { actor: a, terms, confirmation: 'WIPE', fingerprint: p.fingerprint, now: now() }),
      ),
    );
    expect(asks.filter((r) => r.ok)).toHaveLength(1);
    const found = asks.find((r) => r.ok);
    if (!found?.ok) throw new Error('aucune demande créée');
    const req = found;
    const requester = req.request.requestedBy.id === OWNER_ID ? A2() : A1();
    const f = (await previewWipe(prisma()))!.fingerprint;
    const done = await Promise.all(
      [1, 2, 3].map(() =>
        approveWipe(prisma(), { actor: requester, requestId: req.request.id, confirmation: 'WIPE', fingerprint: f, now: now() }),
      ),
    );
    expect(done.filter((r) => r.ok)).toHaveLength(1);
    expect(await db().gameSession.count({ where: { status: 'ACTIVE' } })).toBe(1);
    expect(await db().gameSession.count()).toBe(2);
  });

  it('écritures concurrentes : chacune atterrit dans UNE session, les chiffres figés correspondent à l’archive', async () => {
    await fillSession();
    const req = await propose();
    const f = (await previewWipe(prisma()))!.fingerprint;
    const writes = Array.from({ length: 12 }, () => contribute('10').catch(() => null));
    const wipe = approveWipe(prisma(), { actor: A2(), requestId: req.id, confirmation: 'WIPE', fingerprint: f, now: now() });
    const [res] = await Promise.all([wipe, ...writes]);
    // Soit le Wipe passe (empreinte inchangée), soit une écriture a changé l'aperçu avant : dans les deux cas, état cohérent.
    const sessions = await db().gameSession.findMany({ orderBy: { number: 'asc' } });
    expect(sessions.filter((s) => s.status === 'ACTIVE')).toHaveLength(1);
    for (const s of sessions) {
      const live = await computeSessionStats(db(), s.id);
      if (s.status === 'ARCHIVED') {
        expect((s.summary as { earned: string }).earned).toBe(live.earned);
        expect((s.summary as { contributionCount: number }).contributionCount).toBe(live.contributionCount);
      }
    }
    if (res.ok) expect(sessions).toHaveLength(2);
    expect(await db().contribution.count({ where: { sessionId: null } })).toBe(0);
  });

  it('les confirmations Discord financières en attente sont refusées au Wipe', async () => {
    await db().discordPendingAction.create({
      data: {
        id: 'pending-old-1',
        actorDiscordId: CAP.discordId,
        kind: 'CONTRIBUTION',
        targetDiscordId: MEMBER_ID,
        amount: '10',
        contributedAt: new Date(now().getTime() - DAY),
        expiresAt: new Date(now().getTime() + 60_000),
      },
    });
    expect((await previewWipe(prisma()))!.pendingDiscordConfirmations).toBe(1);
    const req = await propose();
    expect((await approve(req.id)).ok).toBe(true);
    expect((await db().discordPendingAction.findUniqueOrThrow({ where: { id: 'pending-old-1' } })).status).toBe('refused');
  });

  it('l’audit trace les deux administrateurs sans montant ni motif', async () => {
    await fillSession();
    const req = await propose();
    await approve(req.id);
    const logs = await db().auditLog.findMany({ where: { action: { startsWith: 'wipe.' } }, orderBy: { createdAt: 'asc' } });
    expect(logs.map((l) => [l.action, l.actorDiscordId])).toEqual([
      ['wipe.requested', OWNER_ID],
      ['wipe.executed', ADMIN2],
    ]);
    const blob = JSON.stringify(logs.map((l) => l.details));
    expect(blob).not.toContain('chang');
    expect(blob).not.toContain('1000');
  });
});

describe('archives en lecture seule (déclencheurs)', () => {
  it('aucune écriture, correction, annulation, rattachement ni suppression dans une session archivée', async () => {
    await fillSession();
    const old = (await getActiveSession(prisma()))!;
    const c = await db().contribution.findFirstOrThrow({ where: { sessionId: old.id } });
    const req = await propose();
    await approve(req.id);
    // Annulation applicative : refusée proprement.
    const r = await cancelContribution(prisma(), {
      actor: CAP,
      contributionId: c.id,
      expectedVersion: c.version,
      reason: 'tentative',
      now: now(),
    });
    expect(r).toMatchObject({ ok: false, code: 'archived' });
    // Base : modification directe, déplacement de session, insertion explicite et suppression sont refusés.
    await expect(db().contribution.update({ where: { id: c.id }, data: { amount: '1' } })).rejects.toThrow();
    const fresh = (await getActiveSession(prisma()))!;
    await expect(db().contribution.update({ where: { id: c.id }, data: { sessionId: fresh.id } })).rejects.toThrow();
    await expect(
      db().contribution.create({
        data: {
          memberDiscordId: MEMBER_ID,
          amount: '5',
          originalAmount: '5',
          contributedAt: now(),
          idempotencyKey: newKey(),
          recordedByDiscordId: CAP.discordId,
          recordedByName: 'c',
          recordedAt: now(),
          sessionId: old.id,
        },
      }),
    ).rejects.toThrow();
    await expect(db().gameSession.delete({ where: { id: old.id } })).rejects.toThrow();
    await expect(db().gameSession.update({ where: { id: old.id }, data: { name: 'renommée' } })).rejects.toThrow(/lecture seule/);
    await expect(db().wipeRequest.delete({ where: { id: req.id } })).rejects.toThrow();
    // Les montants de l'archive sont intacts.
    expect((await db().contribution.findUniqueOrThrow({ where: { id: c.id } })).amount.toFixed(0)).toBe(c.amount.toFixed(0));
  });
});

describe('API — droits', () => {
  let founder: LoginResult;
  let second: LoginResult;
  let viewer: LoginResult;
  let nobody: LoginResult;
  const opt = (s: LoginResult | null, extra: Record<string, unknown> = {}) => ({
    ...(s ? { cookie: s.cookie!, csrf: s.csrf! } : {}),
    ...extra,
  });
  const get = (s: LoginResult | null) => handleGetWipe(env.deps, request('/api/admin/wipe', opt(s)));
  const post = (s: LoginResult | null, body: unknown, extra: Record<string, unknown> = {}) =>
    handleRequestWipe(env.deps, request('/api/admin/wipe', opt(s, { method: 'POST', body, ...extra })));

  beforeEach(async () => {
    founder = await login(env, OWNER_ID);
    second = await login(env, ADMIN2);
    // Un titulaire de sessions.view qui n'est PAS administrateur principal.
    await db().rolePermission.create({ data: { roleId: ROLE_ADMIN, permission: 'sessions.view' } });
    viewer = (await member(env, 'lecteur', [ROLE_ADMIN])).session;
    nobody = (await member(env, 'sansdroit', [ROLE_MEMBER])).session;
  });

  it('401 sans connexion, 403 sans permission, 403 pour un non-principal même avec sessions.view', async () => {
    expect((await handleListSessions(env.deps, request('/api/sessions'))).status).toBe(401);
    expect((await get(null)).status).toBe(401);
    expect((await handleListSessions(env.deps, request('/api/sessions', opt(nobody)))).status).toBe(403);
    expect((await get(nobody)).status).toBe(403);
    expect((await handleListSessions(env.deps, request('/api/sessions', opt(viewer)))).status).toBe(200);
    expect((await get(viewer)).status).toBe(403);
    expect((await post(viewer, { ...terms, confirmation: 'WIPE', fingerprint: 'x' })).status).toBe(403);
    expect(await db().wipeRequest.count()).toBe(0);
  });

  it('un administrateur principal peut consulter ; CSRF et origine exigés ; entrées validées', async () => {
    const g = await get(founder);
    expect(g.status).toBe(200);
    const { preview } = (await g.json()) as { preview: { fingerprint: string } };
    const body = {
      reason: terms.reason,
      newName: terms.newName,
      newServerName: terms.newServerName,
      confirmation: 'WIPE',
      fingerprint: preview.fingerprint,
    };
    expect((await post(founder, body, { csrf: 'mauvais' })).status).toBe(403);
    expect((await post(founder, { ...body, confirmation: 'wipe' })).status).toBe(422);
    expect((await post(founder, { ...body, reason: 'x' })).status).toBe(422);
    expect((await post(founder, { ...body, extra: 1, reason: 12 })).status).toBe(400);
    const ok = await post(founder, body);
    expect(ok.status).toBe(201);
    const { request: r } = (await ok.json()) as { request: { id: string } };
    // Le demandeur ne peut pas valider ; le second administrateur le peut.
    const resolve = (s: LoginResult, b: unknown) =>
      handleResolveWipe(env.deps, request(`/api/admin/wipe/${r.id}`, opt(s, { method: 'POST', body: b })), r.id);
    const g2 = (await (await get(second)).json()) as { preview: { fingerprint: string } };
    expect((await resolve(founder, { action: 'approve', confirmation: 'WIPE', fingerprint: g2.preview.fingerprint })).status).toBe(409);
    expect((await resolve(viewer, { action: 'approve', confirmation: 'WIPE', fingerprint: g2.preview.fingerprint })).status).toBe(403);
    expect((await resolve(second, { action: 'approve', confirmation: 'WIPE' })).status).toBe(409);
    const done = await resolve(second, { action: 'approve', confirmation: 'WIPE', fingerprint: g2.preview.fingerprint });
    expect(done.status).toBe(200);
    expect((await getActiveSession(prisma()))!.number).toBe(2);
  });

  it('archives et comparaison : lecture seule, identifiants validés', async () => {
    const list = (await (await handleListSessions(env.deps, request('/api/sessions', opt(viewer)))).json()) as {
      sessions: { id: string }[];
    };
    const id = list.sessions[0]!.id;
    expect((await handleGetSession(env.deps, request(`/api/sessions/${id}`, opt(viewer)), id)).status).toBe(200);
    expect((await handleGetSession(env.deps, request('/api/sessions/zz', opt(viewer)), 'zz')).status).toBe(404);
    expect((await handleCompareSessions(env.deps, request('/api/sessions/compare?ids=a', opt(viewer)))).status).toBe(422);
    expect((await handleCompareSessions(env.deps, request(`/api/sessions/compare?ids=${id},session-fantome`, opt(viewer)))).status).toBe(
      200,
    );
  });

  it('le menu : « Sessions » avec sessions.view, « Wipe » avec sessions.view + admin.access', () => {
    const hrefs = (p: string[]) => visibleRoutes(new Set(p) as never).map((r) => r.href);
    expect(hrefs(['dashboard.view'])).not.toContain('/sessions');
    expect(hrefs(['sessions.view'])).toContain('/sessions');
    expect(hrefs(['sessions.view'])).not.toContain('/admin/wipe');
    expect(hrefs(['sessions.view', 'admin.access'])).toContain('/admin/wipe');
  });
});
