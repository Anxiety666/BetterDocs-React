import { beforeEach, describe, expect, it } from 'vitest';
import {
  handleCancelContribution,
  handleCorrectContribution,
  handleLeaderboard,
  handleMemberContributions,
  handleRecordContribution,
} from '@/server/handlers/contributions';
import { ROLE_MEMBER } from './helpers';
import { C, call, iso, json, member, newKey, request, seedKnownMember, setupPhase3, type Env, type LoginResult } from './phase3-helpers';

let env: Env;
beforeEach(async () => {
  env = await setupPhase3();
});

const userId = async (discordId: string) => (await env.deps.prisma.user.findUniqueOrThrow({ where: { discordId } })).id;
const now = () => env.deps.now();
const daysAgo = (n: number) => new Date(now().getTime() - n * 86_400_000);

async function give(
  s: LoginResult | null,
  donorDiscordId: string,
  body: Record<string, unknown> = {},
  extra: Parameters<typeof request>[1] = {},
) {
  const id = await userId(donorDiscordId);
  return handleRecordContribution(
    env.deps,
    request(`/api/contributions/members/${id}`, {
      method: 'POST',
      ...(s ? call(s) : {}),
      body: { amount: '1000', contributedAt: iso(daysAgo(1)), idempotencyKey: newKey(), ...body },
      ...extra,
    }),
    id,
  );
}
async function fiche(s: LoginResult | null, donorDiscordId: string, qs = '') {
  const id = await userId(donorDiscordId);
  return handleMemberContributions(env.deps, request(`/api/contributions/members/${id}${qs}`, { ...(s ? call(s) : {}) }), id);
}
const board = (s: LoginResult | null, qs = '') =>
  handleLeaderboard(env.deps, request(`/api/contributions/leaderboard${qs}`, { ...(s ? call(s) : {}) }));
const correct = (s: LoginResult | null, id: string, body: Record<string, unknown>, extra: Parameters<typeof request>[1] = {}) =>
  handleCorrectContribution(env.deps, request(`/api/contributions/${id}`, { method: 'PATCH', ...(s ? call(s) : {}), body, ...extra }), id);
const cancel = (s: LoginResult | null, id: string, body: Record<string, unknown>) =>
  handleCancelContribution(env.deps, request(`/api/contributions/${id}/cancel`, { method: 'POST', ...(s ? call(s) : {}), body }), id);

interface Ficher {
  summary?: { total: string; count: number; last: { amount: string } | null };
  rank?: number | null;
  history?: {
    items: {
      id: string;
      amount: string;
      originalAmount: string;
      status: string;
      version: number;
      revisions: unknown[];
      comment: string | null;
    }[];
    total: number;
  };
  capabilities: { canCreate: boolean; canCorrect: boolean };
}

/** Crée un capitaine, un membre ordinaire (donateur) et enregistre `amounts` pour ce dernier. */
async function scene() {
  const cap = await member(env, 'capitaine', [C.CAPITAINE]);
  const donor = await member(env, 'donateur', [C.MEMBRE]);
  return { cap, donor };
}

describe('contributions — matrice des permissions (côté serveur)', () => {
  it('sans session : 401 partout ; sans aucune permission de contribution : 403 partout', async () => {
    const { donor } = await scene();
    const nobody = await member(env, 'rien', [ROLE_MEMBER]);
    const cid = 'a'.repeat(25);
    for (const res of [
      await fiche(null, donor.id),
      await board(null),
      await give(null, donor.id),
      await correct(null, cid, {}),
      await cancel(null, cid, {}),
    ]) {
      expect(res.status).toBe(401);
    }
    for (const res of [await fiche(nobody.session, donor.id), await board(nobody.session), await give(nobody.session, donor.id)]) {
      expect(res.status).toBe(403);
    }
    expect((await correct(nobody.session, cid, { expectedVersion: 1, amount: '5', reason: 'erreur de saisie' })).status).toBe(403);
    expect((await cancel(nobody.session, cid, { expectedVersion: 1, reason: 'erreur de saisie' })).status).toBe(403);
  });

  it('chaque permission ouvre SA section et aucune autre (total, historique, classement)', async () => {
    const { cap, donor } = await scene();
    expect((await give(cap.session, donor.id, { amount: '2500' })).status).toBe(201);

    const only = async (role: string) => {
      const m = await member(env, `lecteur-${role.slice(-2)}`, [role]);
      return json<Ficher>(await fiche(m.session, donor.id));
    };
    const v = await only(C.VIEW);
    expect(v.summary?.total).toBe('2500');
    expect(v.history).toBeUndefined();
    expect(v.rank).toBeUndefined();

    const h = await only(C.HISTORY);
    expect(h.history?.items).toHaveLength(1);
    expect(h.summary).toBeUndefined();
    expect(h.rank).toBeUndefined();

    const b = await only(C.BOARD);
    expect(b.rank).toBe(1);
    expect(b.summary).toBeUndefined();
    expect(b.history).toBeUndefined();

    // Le classement lui-même exige contributions.leaderboard.view.
    const viewer = await member(env, 'lecteur-vue', [C.VIEW]);
    expect((await board(viewer.session)).status).toBe(403);
    const boardViewer = await member(env, 'lecteur-classement', [C.BOARD]);
    expect((await board(boardViewer.session)).status).toBe(200);
  });

  it('corriger ou annuler exige contributions.correct ET contributions.history.view : aucun droit isolé ne suffit (rôles placés au-dessus du donateur)', async () => {
    const { cap, donor } = await scene();
    const created = await json<{ contribution: { id: string; version: number } }>(await give(cap.session, donor.id, { amount: '900' }));
    const id = created.contribution.id;
    for (const role of [C.HISTORY, C.CORRECT, C.CREATE, C.VIEW, C.BOARD]) {
      const m = await member(env, `seul-${role.slice(-2)}`, [role]);
      const body = { expectedVersion: 1, amount: '1', reason: 'erreur de saisie' };
      expect((await correct(m.session, id, body)).status, `correction avec ${role}`).toBe(403);
      expect((await cancel(m.session, id, { expectedVersion: 1, reason: 'erreur de saisie' })).status, `annulation avec ${role}`).toBe(403);
    }
    expect((await json<Ficher>(await fiche(donor.session, donor.id))).summary?.total).toBe('900');
    const both = await member(env, 'correcteur', [C.CORRECT_HISTORY]);
    expect((await correct(both.session, id, { expectedVersion: 1, amount: '1000', reason: 'erreur de saisie' })).status).toBe(200);
  });

  it('le rôle Membre (modèle) consulte tout mais ne peut ni enregistrer, ni corriger, ni annuler : lecture seule, y compris sur son propre historique', async () => {
    const { cap, donor } = await scene();
    const created = await json<{ contribution: { id: string; version: number } }>(await give(cap.session, donor.id, { amount: '700' }));

    const own = await json<Ficher>(await fiche(donor.session, donor.id));
    expect(own.summary?.total).toBe('700');
    expect(own.history?.items).toHaveLength(1);
    expect(own.rank).toBe(1);
    expect(own.capabilities).toEqual({ canCreate: false, canCorrect: false });
    expect((await board(donor.session)).status).toBe(200);

    expect((await give(donor.session, donor.id)).status).toBe(403); // même pour soi
    const other = await member(env, 'autre', [C.MEMBRE]);
    expect((await give(donor.session, other.id)).status).toBe(403);
    expect((await correct(donor.session, created.contribution.id, { expectedVersion: 1, amount: '1', reason: 'je triche' })).status).toBe(
      403,
    );
    expect((await cancel(donor.session, created.contribution.id, { expectedVersion: 1, reason: 'je triche' })).status).toBe(403);
    const after = await json<Ficher>(await fiche(donor.session, donor.id));
    expect(after.summary?.total).toBe('700');
  });

  it('un membre ne peut modifier AUCUNE information du profil d’un autre : le profil reste hors de portée des permissions de contribution', async () => {
    const { cap, donor } = await scene();
    const before = await env.deps.prisma.user.findUniqueOrThrow({ where: { discordId: donor.id } });
    const { handleUpdateProfile } = await import('@/server/handlers/profile');
    // Le capitaine n'a pas profile.update ; même avec, le schéma strict refuse toute cible autre que soi.
    const res = await handleUpdateProfile(
      env.deps,
      request('/api/profile', { method: 'PATCH', ...call(cap.session), body: { discordId: donor.id, robPseudo: 'Pirate' } }),
    );
    expect([400, 403]).toContain(res.status);
    const after = await env.deps.prisma.user.findUniqueOrThrow({ where: { discordId: donor.id } });
    expect(after.robPseudo).toBe(before.robPseudo);
    expect(after.bio).toBe(before.bio);
  });

  it('le capitaine enregistre, sans obtenir aucun droit sur le profil ou l’administration', async () => {
    const { cap, donor } = await scene();
    expect((await give(cap.session, donor.id)).status).toBe(201);
    const perms = (await env.deps.prisma.rolePermission.findMany({ where: { roleId: C.CAPITAINE } })).map((p) => p.permission);
    expect(perms).not.toContain('profile.update');
    expect(perms).not.toContain('members.details.view');
    expect(perms.some((p) => p.startsWith('admin.') || p === 'permissions.manage' || p.startsWith('settings.'))).toBe(false);
  });

  it('CSRF, origine, JSON, taille et schéma strict sont exigés ; aucun champ de gestion n’est injectable', async () => {
    const { cap, donor } = await scene();
    expect((await give(cap.session, donor.id, {}, { csrf: 'faux' })).status).toBe(403);
    expect((await give(cap.session, donor.id, {}, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await give(cap.session, donor.id, {}, { contentType: 'text/plain' })).status).toBe(415);
    for (const extra of [{ recordedBy: 'x' }, { status: 'CANCELLED' }, { memberDiscordId: '1' }, { version: 9 }, { originalAmount: '5' }]) {
      expect((await give(cap.session, donor.id, extra)).status, JSON.stringify(extra)).toBe(400);
    }
    const huge = await give(cap.session, donor.id, { comment: 'x'.repeat(5000) });
    expect([400, 413]).toContain(huge.status);
    expect(await env.deps.prisma.contribution.count()).toBe(0);
  });

  it('identifiants malformés (traversée, injection) refusés sans toucher la base', async () => {
    const { cap } = await scene();
    for (const bad of ['../etc/passwd', 'x\'; DROP TABLE "Contribution";--', 'AAA', '']) {
      const res = await handleRecordContribution(
        env.deps,
        request(`/api/contributions/members/${encodeURIComponent(bad)}`, {
          method: 'POST',
          ...call(cap.session),
          body: { amount: '1', contributedAt: iso(daysAgo(1)), idempotencyKey: newKey() },
        }),
        bad,
      );
      expect([400, 404]).toContain(res.status);
    }
    const unknown = await handleRecordContribution(
      env.deps,
      request(`/api/contributions/members/${'z'.repeat(25)}`, {
        method: 'POST',
        ...call(cap.session),
        body: { amount: '1', contributedAt: iso(daysAgo(1)), idempotencyKey: newKey() },
      }),
      'z'.repeat(25),
    );
    expect(unknown.status).toBe(404);
    expect(await env.deps.prisma.contribution.count()).toBe(0);
  });
});

describe('contributions — enregistrement et calculs exacts', () => {
  it('enregistre un don (montant, date, commentaire, auteur, date d’enregistrement) et le journalise sans copier le contenu', async () => {
    const { cap, donor } = await scene();
    const date = daysAgo(2);
    const res = await give(cap.session, donor.id, { amount: '123 456', contributedAt: iso(date), comment: '  Don   du soir ' });
    expect(res.status).toBe(201);
    const body = await json<{ contribution: Record<string, unknown>; duplicate: boolean }>(res);
    expect(body.duplicate).toBe(false);
    const row = await env.deps.prisma.contribution.findFirstOrThrow();
    expect(row.memberDiscordId).toBe(donor.id);
    expect(row.amount.toFixed(0)).toBe('123456');
    expect(row.originalAmount.toFixed(0)).toBe('123456');
    expect(row.contributedAt).toEqual(date);
    expect(row.comment).toBe('Don du soir');
    expect(row.recordedByDiscordId).toBe(cap.id);
    expect(Math.abs(row.recordedAt.getTime() - now().getTime())).toBeLessThan(5_000);
    const audit = await env.deps.prisma.auditLog.findFirstOrThrow({ where: { action: 'contribution.created' } });
    expect(audit.actorDiscordId).toBe(cap.id);
    expect(audit.targetId).toBe(donor.id);
    expect(JSON.stringify(audit.details)).not.toContain('123');
    expect(JSON.stringify(audit.details)).not.toContain('Don du soir');
  });

  it('refuse montants nuls, négatifs, décimaux, flottants JSON, exposants, énormes ; dates futures ou absurdes ; commentaires interdits', async () => {
    const { cap, donor } = await scene();
    for (const amount of ['0', '-5', '1.5', '1e3', 'NaN', 'Infinity', '', ' ', '1 000 000 000 000 001', '99999999999999999999', '０１']) {
      const res = await give(cap.session, donor.id, { amount });
      expect(res.status, `montant ${amount}`).toBe(422);
    }
    for (const amount of [1000, 1.5, null, true, ['1']]) {
      expect((await give(cap.session, donor.id, { amount })).status, `type ${JSON.stringify(amount)}`).toBe(400);
    }
    expect((await give(cap.session, donor.id, { contributedAt: iso(new Date(now().getTime() + 3_600_000)) })).status).toBe(422);
    expect((await give(cap.session, donor.id, { contributedAt: '1999-12-31T00:00:00Z' })).status).toBe(422);
    expect((await give(cap.session, donor.id, { contributedAt: 'hier' })).status).toBe(400);
    expect((await give(cap.session, donor.id, { comment: 'abc‮def' })).status).toBe(422);
    expect((await give(cap.session, donor.id, { comment: 'x'.repeat(301) })).status).toBe(422);
    expect(await env.deps.prisma.contribution.count()).toBe(0);
    // Valeurs limites valides.
    expect((await give(cap.session, donor.id, { amount: '1' })).status).toBe(201);
    expect((await give(cap.session, donor.id, { amount: '1000000000000000' })).status).toBe(201);
  });

  it('les totaux sont EXACTS : aucune erreur d’arrondi, même avec des montants que les flottants ne représentent pas', async () => {
    const { cap, donor } = await scene();
    // Dix dons de 999 999 999 999 999 + 1 : 9 999 999 999 999 991 dépasse 2^53 et n'est pas représentable en flottant.
    for (const amount of [...Array<string>(10).fill('999999999999999'), '1']) {
      expect((await give(cap.session, donor.id, { amount })).status).toBe(201);
    }
    const f = await json<Ficher>(await fiche(donor.session, donor.id));
    expect(f.summary?.total).toBe('9999999999999991');
    expect(String(Number('9999999999999991'))).not.toBe('9999999999999991'); // preuve : le flottant se tromperait
    expect(f.summary?.count).toBe(11);
    const lb = await json<{ entries: { total: string }[]; summary: { total: string } }>(await board(donor.session));
    expect(lb.entries[0]?.total).toBe('9999999999999991');
    expect(lb.summary.total).toBe('9999999999999991');
  });

  it('un membre qui a quitté le serveur ou inconnu ne reçoit pas de nouveau don ; son historique reste consultable', async () => {
    const { cap, donor } = await scene();
    await give(cap.session, donor.id, { amount: '50' });
    env.fake.members.delete(donor.id);
    await env.deps.prisma.user.update({ where: { discordId: donor.id }, data: { inGuild: false } });
    expect((await give(cap.session, donor.id)).status).toBe(409);
    const reader = await member(env, 'lecteur', [C.MEMBRE]);
    const f = await json<Ficher>(await fiche(reader.session, donor.id));
    expect(f.summary?.total).toBe('50');
    expect(f.history?.items).toHaveLength(1);
  });

  it('un don au nom d’un membre jamais connecté au site est possible (membre connu par la synchronisation)', async () => {
    const { cap } = await scene();
    const id = '830000000000000077';
    env.fake.addMember({ id, username: 'jamais', roles: [] });
    await seedKnownMember(env, { id, username: 'jamais', roleIds: [] });
    expect((await give(cap.session, id, { amount: '12' })).status).toBe(201);
  });
});

describe('contributions — hiérarchie', () => {
  it('un capitaine ne peut enregistrer ni pour lui-même, ni pour un capitaine de rang égal, ni pour un rôle supérieur ; l’administrateur principal est hors hiérarchie', async () => {
    const cap = await member(env, 'cap', [C.CAPITAINE]);
    const bis = await member(env, 'bis', [C.CAPITAINE_BIS]);
    const founder = await member(env, 'fondateur', [C.FONDATEUR]);
    const low = await member(env, 'bas', [C.MEMBRE]);
    const noneId = '830000000000000066';
    env.fake.addMember({ id: noneId, username: 'sansrole', roles: [] });
    await seedKnownMember(env, { id: noneId, username: 'sansrole', roleIds: [] });

    expect((await give(cap.session, cap.id)).status).toBe(403);
    expect((await give(cap.session, bis.id)).status).toBe(403); // rang égal
    expect((await give(cap.session, founder.id)).status).toBe(403); // rang supérieur
    expect((await give(cap.session, low.id)).status).toBe(201);
    expect((await give(cap.session, noneId)).status).toBe(201); // aucun rôle = au plus bas
    expect(await env.deps.prisma.contribution.count()).toBe(2);

    // Un fondateur (rôle) agit sur un capitaine, mais pas sur lui-même.
    expect((await give(founder.session, cap.id)).status).toBe(201);
    expect((await give(founder.session, founder.id)).status).toBe(403);

    // Administrateur principal : hors hiérarchie.
    const { OWNER_ID } = await import('./helpers');
    env.fake.addMember({ id: OWNER_ID, username: 'proprio', roles: [] });
    const owner = (await import('./helpers')).login(env, OWNER_ID);
    const ownerSession = await owner;
    expect((await give(ownerSession, founder.id)).status).toBe(201);

    const blocked = await env.deps.prisma.auditLog.findMany({
      where: { action: { in: ['contribution.hierarchy_blocked', 'contribution.self_blocked'] } },
    });
    expect(blocked.length).toBe(4); // 3 refus du capitaine + 1 refus du fondateur sur lui-même
  });

  it('la hiérarchie est lue EN DIRECT : un capitaine promu au rôle du donateur (même rang) perd la main immédiatement', async () => {
    const { cap, donor } = await scene();
    expect((await give(cap.session, donor.id)).status).toBe(201);
    env.fake.members.get(donor.id)!.roles = [C.CAPITAINE]; // promu sur Discord, le cache du site est encore ancien
    expect((await give(cap.session, donor.id)).status).toBe(403);
  });

  it('Discord injoignable : aucune écriture (503), jamais « autorisé par défaut »', async () => {
    const { cap, donor } = await scene();
    env.fake.down = true;
    const res = await give(cap.session, donor.id);
    env.fake.down = false;
    expect(res.status).toBe(503);
    expect(await env.deps.prisma.contribution.count()).toBe(0);
  });
});

describe('contributions — concurrence et doublons', () => {
  it('un double clic (même clé, requêtes SIMULTANÉES) n’enregistre qu’UNE contribution ; toutes les réponses désignent la même', async () => {
    const { cap, donor } = await scene();
    const key = newKey();
    const contributedAt = iso(daysAgo(1)); // fixe : la même demande renvoyée à l'identique
    const results = await Promise.all(
      Array.from({ length: 8 }, () => give(cap.session, donor.id, { amount: '4200', contributedAt, idempotencyKey: key })),
    );
    const bodies = await Promise.all(results.map((r) => json<{ contribution: { id: string }; duplicate: boolean }>(r)));
    expect(results.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(new Set(bodies.map((b) => b.contribution.id)).size).toBe(1);
    expect(await env.deps.prisma.contribution.count()).toBe(1);
    expect(await env.deps.prisma.auditLog.count({ where: { action: 'contribution.created' } })).toBe(1);
  });

  it('rejouer la même clé avec d’autres données est refusé (409) ; deux dons identiques avec deux clés différentes sont deux dons', async () => {
    const { cap, donor } = await scene();
    const key = newKey();
    const contributedAt = iso(daysAgo(1));
    expect((await give(cap.session, donor.id, { amount: '10', contributedAt, idempotencyKey: key })).status).toBe(201);
    expect((await give(cap.session, donor.id, { amount: '10', contributedAt, idempotencyKey: key })).status).toBe(200);
    expect((await give(cap.session, donor.id, { amount: '11', contributedAt, idempotencyKey: key })).status).toBe(409);
    expect((await give(cap.session, donor.id, { amount: '10' })).status).toBe(201);
    expect(await env.deps.prisma.contribution.count()).toBe(2);
    expect((await give(cap.session, donor.id, { idempotencyKey: 'trop-court' })).status).toBe(400);
  });

  it('deux corrections simultanées de la même version : une seule réussit, l’autre est un conflit ; l’historique reste cohérent', async () => {
    const { cap, donor } = await scene();
    const boss = await member(env, 'boss', [C.FONDATEUR]);
    const { contribution } = await json<{ contribution: { id: string } }>(await give(cap.session, donor.id, { amount: '100' }));
    const [a, b] = await Promise.all([
      correct(boss.session, contribution.id, { expectedVersion: 1, amount: '200', reason: 'première correction' }),
      correct(boss.session, contribution.id, { expectedVersion: 1, amount: '300', reason: 'seconde correction' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const row = await env.deps.prisma.contribution.findUniqueOrThrow({ where: { id: contribution.id }, include: { revisions: true } });
    expect(row.version).toBe(2);
    expect(row.revisions).toHaveLength(1);
    expect(row.originalAmount.toFixed(0)).toBe('100');
    expect(['200', '300']).toContain(row.amount.toFixed(0));
  });

  it('annulation et correction simultanées : un seul gagnant ; une contribution annulée ne se corrige plus', async () => {
    const { cap, donor } = await scene();
    const boss = await member(env, 'boss', [C.FONDATEUR]);
    const { contribution } = await json<{ contribution: { id: string } }>(await give(cap.session, donor.id, { amount: '100' }));
    const [a, b] = await Promise.all([
      cancel(boss.session, contribution.id, { expectedVersion: 1, reason: 'doublon constaté' }),
      correct(boss.session, contribution.id, { expectedVersion: 1, amount: '150', reason: 'montant corrigé' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await env.deps.prisma.contributionRevision.count()).toBe(1);
  });
});

describe('contributions — corrections et annulations', () => {
  async function seeded() {
    const { cap, donor } = await scene();
    const boss = await member(env, 'boss', [C.FONDATEUR]);
    const { contribution } = await json<{ contribution: { id: string; version: number } }>(
      await give(cap.session, donor.id, { amount: '1000', comment: 'initial' }),
    );
    return { cap, donor, boss, id: contribution.id };
  }

  it('la correction conserve le montant initial, enregistre motif, auteur et date, et met les totaux à jour', async () => {
    const { donor, boss, id } = await seeded();
    env.advance(60_000);
    const res = await correct(boss.session, id, { expectedVersion: 1, amount: '1500', comment: 'corrigé', reason: 'Erreur de frappe' });
    expect(res.status).toBe(200);
    const body = await json<{
      contribution: {
        amount: string;
        originalAmount: string;
        version: number;
        revisions: { reason: string; by: string; previousAmount: string; newAmount: string; at: string }[];
      };
    }>(res);
    expect(body.contribution).toMatchObject({ amount: '1500', originalAmount: '1000', version: 2 });
    expect(body.contribution.revisions).toHaveLength(1);
    expect(body.contribution.revisions[0]).toMatchObject({
      reason: 'Erreur de frappe',
      by: 'boss',
      previousAmount: '1000',
      newAmount: '1500',
      at: expect.any(String) as string,
    });
    const f = await json<Ficher>(await fiche(donor.session, donor.id));
    expect(f.summary?.total).toBe('1500');
    const audit = await env.deps.prisma.auditLog.findFirstOrThrow({ where: { action: 'contribution.corrected' } });
    expect(audit.actorDiscordId).toBe(boss.id);
    expect(JSON.stringify(audit.details)).not.toContain('1500');
  });

  it('l’annulation n’efface rien : la contribution reste dans l’historique, annulée, et n’est plus comptée ; elle est définitive', async () => {
    const { donor, boss, id } = await seeded();
    expect((await cancel(boss.session, id, { expectedVersion: 1, reason: 'Don saisi en double' })).status).toBe(200);
    const f = await json<Ficher>(await fiche(donor.session, donor.id));
    expect(f.summary).toMatchObject({ total: '0', count: 0, last: null });
    expect(f.rank).toBeNull();
    expect(f.history?.items).toHaveLength(1);
    expect(f.history?.items[0]).toMatchObject({ status: 'CANCELLED', amount: '1000', originalAmount: '1000' });
    expect(f.history?.items[0]?.revisions).toHaveLength(1);
    expect((await cancel(boss.session, id, { expectedVersion: 2, reason: 'encore une fois' })).status).toBe(409);
    expect((await correct(boss.session, id, { expectedVersion: 2, amount: '5', reason: 'tentative tardive' })).status).toBe(409);
    expect(await env.deps.prisma.contribution.count()).toBe(1);
  });

  it('motif obligatoire (5 à 300 caractères), au moins un champ modifié, valeurs validées comme à la création', async () => {
    const { boss, id } = await seeded();
    for (const reason of ['', 'ab', 'x'.repeat(301), 'abc‮def motif']) {
      expect((await correct(boss.session, id, { expectedVersion: 1, amount: '5', reason })).status, reason).toBe(422);
      expect((await cancel(boss.session, id, { expectedVersion: 1, reason })).status, reason).toBe(422);
    }
    expect((await correct(boss.session, id, { expectedVersion: 1, reason: 'motif valable' })).status).toBe(422); // rien à corriger
    expect((await correct(boss.session, id, { expectedVersion: 1, amount: '1000', reason: 'motif valable' })).status).toBe(422); // inchangé
    expect((await correct(boss.session, id, { expectedVersion: 1, amount: '-1', reason: 'motif valable' })).status).toBe(422);
    expect((await correct(boss.session, id, { expectedVersion: 1, amount: 5, reason: 'motif valable' })).status).toBe(400);
    expect(
      (await correct(boss.session, id, { expectedVersion: 1, memberDiscordId: '1', amount: '5', reason: 'motif valable' })).status,
    ).toBe(400);
    expect((await correct(boss.session, id, { amount: '5', reason: 'motif valable' })).status).toBe(400);
    expect((await env.deps.prisma.contribution.findUniqueOrThrow({ where: { id } })).version).toBe(1);
  });

  it('version périmée : 409 avec l’état courant, rien d’écrasé', async () => {
    const { boss, id } = await seeded();
    expect((await correct(boss.session, id, { expectedVersion: 1, amount: '2000', reason: 'première étape' })).status).toBe(200);
    const stale = await correct(boss.session, id, { expectedVersion: 1, amount: '3000', reason: 'version périmée' });
    expect(stale.status).toBe(409);
    expect((await json<{ erreur: string; current: { amount: string } }>(stale)).current.amount).toBe('2000');
  });

  it('un capitaine ne corrige ni ses propres contributions (donateur), ni celles d’un capitaine de rang égal ou d’un rôle supérieur', async () => {
    const boss = await member(env, 'boss', [C.FONDATEUR]);
    const cap = await member(env, 'cap', [C.CAPITAINE]);
    const bis = await member(env, 'bis', [C.CAPITAINE_BIS]);
    const low = await member(env, 'bas', [C.MEMBRE]);
    const own = (await json<{ contribution: { id: string } }>(await give(boss.session, cap.id))).contribution.id;
    const peer = (await json<{ contribution: { id: string } }>(await give(boss.session, bis.id))).contribution.id;
    const top = (await json<{ contribution: { id: string } }>(await give(boss.session, low.id))).contribution.id;

    for (const id of [own, peer]) {
      expect((await correct(cap.session, id, { expectedVersion: 1, amount: '1', reason: 'tentative interdite' })).status).toBe(403);
      expect((await cancel(cap.session, id, { expectedVersion: 1, reason: 'tentative interdite' })).status).toBe(403);
    }
    // Contribution d'un fondateur : hors de portée d'un capitaine.
    const founderRow = await env.deps.prisma.contribution.create({
      data: {
        memberDiscordId: boss.id,
        amount: 5,
        originalAmount: 5,
        contributedAt: daysAgo(1),
        idempotencyKey: newKey(),
        recordedByDiscordId: cap.id,
        recordedByName: 'x',
        recordedAt: now(),
      },
    });
    expect((await correct(cap.session, founderRow.id, { expectedVersion: 1, amount: '1', reason: 'tentative interdite' })).status).toBe(
      403,
    );
    // Un membre de rang inférieur : autorisé.
    expect((await correct(cap.session, top, { expectedVersion: 1, amount: '1234', reason: 'correction légitime' })).status).toBe(200);
    const rows = await env.deps.prisma.contribution.findMany({ where: { id: { in: [own, peer, founderRow.id] } } });
    expect(rows.every((r) => r.version === 1 && r.status === 'ACTIVE')).toBe(true);
    expect(
      await env.deps.prisma.auditLog.count({ where: { action: { in: ['contribution.hierarchy_blocked', 'contribution.self_blocked'] } } }),
    ).toBe(5);
  });

  it('corriger exige contributions.correct ET contributions.history.view (on ne corrige pas ce qu’on ne peut pas voir)', async () => {
    const { donor, id } = await seeded();
    const blind = await member(env, 'aveugle', [C.CORRECT]);
    expect((await correct(blind.session, id, { expectedVersion: 1, amount: '5', reason: 'motif valable' })).status).toBe(403);
    const sighted = await member(env, 'voyant', [C.CORRECT_HISTORY]);
    expect((await correct(sighted.session, id, { expectedVersion: 1, amount: '5', reason: 'motif valable' })).status).toBe(200);
    void donor;
  });

  it('identifiant de contribution inconnu ou malformé : 404 / 400, aucune écriture', async () => {
    const boss = await member(env, 'boss', [C.FONDATEUR]);
    expect((await correct(boss.session, 'k'.repeat(25), { expectedVersion: 1, amount: '5', reason: 'motif valable' })).status).toBe(404);
    expect((await correct(boss.session, '../x', { expectedVersion: 1, amount: '5', reason: 'motif valable' })).status).toBe(400);
    expect((await cancel(boss.session, 'k'.repeat(25), { expectedVersion: 1, reason: 'motif valable' })).status).toBe(404);
  });
});

describe('contributions — révocation des droits en cours de session', () => {
  it('retirer contributions.create (rôle Discord) bloque l’enregistrement suivant, sans attendre le cache', async () => {
    const { cap, donor } = await scene();
    expect((await give(cap.session, donor.id)).status).toBe(201);
    env.fake.members.get(cap.id)!.roles = [C.MEMBRE];
    expect((await give(cap.session, donor.id)).status).toBe(403);
    expect(await env.deps.prisma.contribution.count()).toBe(1);
  });

  it('retirer l’historique ou le classement ferme ces sections (revérification ≤ 10 s) ; retirer tous les rôles ferme tout', async () => {
    const { cap, donor } = await scene();
    await give(cap.session, donor.id, { amount: '30' });
    const reader = await member(env, 'lecteur', [C.MEMBRE]);
    const first = await json<Ficher>(await fiche(reader.session, donor.id));
    expect(first.history?.items).toHaveLength(1);
    env.fake.members.get(reader.id)!.roles = [C.VIEW];
    env.advance(11_000);
    const second = await json<Ficher>(await fiche(reader.session, donor.id));
    expect(second.history).toBeUndefined();
    expect(second.summary?.total).toBe('30');
    expect((await board(reader.session)).status).toBe(403);
    env.fake.members.get(reader.id)!.roles = [];
    env.advance(11_000);
    expect((await fiche(reader.session, donor.id)).status).toBe(403);
  });

  it('un membre parti du serveur perd tout accès (session révoquée) ; Discord injoignable : pas de lecture sur données périmées (503)', async () => {
    const { donor } = await scene();
    const reader = await member(env, 'lecteur', [C.MEMBRE]);
    env.fake.down = true;
    env.advance(11_000);
    expect((await fiche(reader.session, donor.id)).status).toBe(503);
    env.fake.down = false;
    env.fake.members.delete(reader.id);
    env.advance(11_000);
    expect((await fiche(reader.session, donor.id)).status).toBe(403);
    expect((await fiche(reader.session, donor.id)).status).toBe(401);
  });

  it('les droits d’écriture d’un capitaine sont revérifiés EN DIRECT : un retrait immédiat sur Discord suffit', async () => {
    const { cap, donor } = await scene();
    const boss = await member(env, 'boss', [C.FONDATEUR]);
    const { contribution } = await json<{ contribution: { id: string } }>(await give(cap.session, donor.id, { amount: '100' }));
    env.fake.members.get(cap.id)!.roles = [C.MEMBRE];
    expect((await correct(cap.session, contribution.id, { expectedVersion: 1, amount: '1', reason: 'motif valable' })).status).toBe(403);
    expect((await cancel(cap.session, contribution.id, { expectedVersion: 1, reason: 'motif valable' })).status).toBe(403);
    expect((await cancel(boss.session, contribution.id, { expectedVersion: 1, reason: 'motif valable' })).status).toBe(200);
  });
});

describe('contributions — fiche (capacités affichées)', () => {
  it('les boutons ne sont proposés que si l’action est permise ET hiérarchiquement possible (indication ; le serveur revérifie)', async () => {
    const cap = await member(env, 'cap', [C.CAPITAINE]);
    const bis = await member(env, 'bis', [C.CAPITAINE_BIS]);
    const low = await member(env, 'bas', [C.MEMBRE]);
    const boss = await member(env, 'boss', [C.FONDATEUR]);
    const caps = async (s: LoginResult, id: string) => (await json<Ficher>(await fiche(s, id))).capabilities;
    expect(await caps(cap.session, low.id)).toEqual({ canCreate: true, canCorrect: true });
    expect(await caps(cap.session, bis.id)).toEqual({ canCreate: false, canCorrect: false });
    expect(await caps(cap.session, cap.id)).toEqual({ canCreate: false, canCorrect: false });
    expect(await caps(cap.session, boss.id)).toEqual({ canCreate: false, canCorrect: false });
    expect(await caps(boss.session, cap.id)).toEqual({ canCreate: true, canCorrect: true });
    expect(await caps(low.session, cap.id)).toEqual({ canCreate: false, canCorrect: false });
  });

  it('pagination de l’historique, annulées comptées, ordre du plus récent au plus ancien', async () => {
    const { cap, donor } = await scene();
    for (let i = 0; i < 5; i++) await give(cap.session, donor.id, { amount: String(100 + i), contributedAt: iso(daysAgo(10 - i)) });
    const p1 = await json<Ficher & { history: { total: number; items: { amount: string }[] } }>(
      await fiche(donor.session, donor.id, '?pageSize=2&page=1'),
    );
    expect(p1.history.total).toBe(5);
    expect(p1.history.items.map((i) => i.amount)).toEqual(['104', '103']);
    const p3 = await json<Ficher & { history: { items: { amount: string }[] } }>(
      await fiche(donor.session, donor.id, '?pageSize=2&page=3'),
    );
    expect(p3.history.items.map((i) => i.amount)).toEqual(['100']);
    expect((await fiche(donor.session, donor.id, '?pageSize=500')).status).toBe(400);
    expect((await fiche(donor.session, donor.id, '?page=0')).status).toBe(400);
  });
});
