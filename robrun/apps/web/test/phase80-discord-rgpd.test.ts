import { beforeEach, describe, expect, it } from 'vitest';
import { approveWipe, previewWipe, requestWipe, type WipeActor } from '@robrun/core';
import { testPrisma } from '../../../test-support/db';
import { CAPITAINE, click, person, setupCommands, slash, type Ctx } from './phase4-helpers';

/** PHASE 8.0 — confirmations Discord financières et sessions ; pseudonymisation RGPD des auteurs de Wipe. */
let c: Ctx;
const prisma = () => c.env.deps.prisma;
const A1: WipeActor = { discordId: '900000000000000001', username: 'fondateur-un', isPrincipalAdmin: true };
const A2: WipeActor = { discordId: '900000000000000002', username: 'fondateur-deux', isPrincipalAdmin: true };
const terms = { reason: 'Le clan change de serveur', newName: 'Session 2', newServerName: 'EU-12' };

async function wipe() {
  const p = (await previewWipe(prisma()))!;
  const r = await requestWipe(prisma(), { actor: A1, terms, confirmation: 'WIPE', fingerprint: p.fingerprint, now: c.env.deps.now() });
  if (!r.ok) throw new Error(JSON.stringify(r));
  const f = (await previewWipe(prisma()))!.fingerprint;
  const d = await approveWipe(prisma(), {
    actor: A2,
    requestId: r.request.id,
    confirmation: 'WIPE',
    fingerprint: f,
    now: c.env.deps.now(),
  });
  if (!d.ok) throw new Error(JSON.stringify(d));
}

describe('confirmations Discord et changement de session', () => {
  let cap: { id: string };
  let alice: { id: string };
  beforeEach(async () => {
    c = await setupCommands();
    cap = await person(c, 'capitaine', [CAPITAINE]);
    alice = await person(c, 'alice', []);
  });

  it('une confirmation affichée avant un Wipe est refusée et n’écrit rien', async () => {
    const i = await slash(c, 'rapporte', cap.id, { joueur: alice.id, montant: '25000' });
    const ok = i.button('ok');
    expect(ok).toBeDefined();
    await wipe();
    const b = await click(c, ok, cap.id);
    expect(b.text).toMatch(/refusée|session|Relancez/);
    expect(await prisma().contribution.count()).toBe(0);
    const row = await prisma().discordPendingAction.findFirstOrThrow();
    expect(row.status).toBe('refused');
  });

  it('une confirmation encore « en attente » mais antérieure à la session active est refusée (filet de sécurité)', async () => {
    const i = await slash(c, 'rapporte', cap.id, { joueur: alice.id, montant: '25000' });
    const ok = i.button('ok');
    await wipe();
    // On simule une demande restée « en attente » malgré le refus groupé du Wipe.
    await prisma().discordPendingAction.updateMany({ data: { status: 'pending', resolvedAt: null } });
    const b = await click(c, ok, cap.id);
    expect(b.text).toContain('session de jeu précédente');
    expect(await prisma().contribution.count()).toBe(0);
    expect((await prisma().discordPendingAction.findFirstOrThrow()).status).toBe('refused');
  });
});

describe('RGPD — auteurs de Wipe', () => {
  it('l’effacement pseudonymise demandeur et valideur sans toucher aux montants ni au résumé', async () => {
    c = await setupCommands();
    await wipe();
    const db = testPrisma();
    const before = await db.gameSession.findFirstOrThrow({ where: { status: 'ARCHIVED' } });
    await db.$queryRawUnsafe(`SELECT public.robrun_privacy_anonymize('${A1.discordId}', false)`);
    const req = await db.wipeRequest.findFirstOrThrow();
    expect(req.requestedById).not.toBe(A1.discordId);
    expect(req.requestedByName).toMatch(/^Ancien membre/);
    expect(req.resolvedById).toBe(A2.discordId);
    const after = await db.gameSession.findFirstOrThrow({ where: { id: before.id } });
    expect(after.summary).toEqual(before.summary);
    expect(after.status).toBe('ARCHIVED');
  });
});
