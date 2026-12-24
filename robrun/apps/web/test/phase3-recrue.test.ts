import { beforeEach, describe, expect, it } from 'vitest';
import { FINANCE_MANAGER_PERMISSIONS, FINANCE_READER_PERMISSIONS, FINANCE_ROLES, RECRUIT_ROLE } from '@robrun/core';
import {
  handleCancelContribution,
  handleCorrectContribution,
  handleMemberContributions,
  handleRecordContribution,
} from '@/server/handlers/contributions';
import {
  handleApplyFinanceRoles,
  handleApplyRecruitRole,
  handleClanFinance,
  handleFinanceLeaderboard,
  handleGetFinanceRoles,
} from '@/server/handlers/finance';
import { handleListMembers } from '@/server/handlers/members';
import { handleDashboard } from '@/server/handlers/dashboard';
import { visibleRoutes } from '@/lib/routes';
import { login } from './helpers';
import { C, call, iso, json, member, newKey, request, setupPhase3, type Env, type LoginResult } from './phase3-helpers';

/**
 * PHASE 3.1 — rôle Discord réel « Recrue » (1571926243769581578) : consultation seule des finances du clan.
 * Tout est exécuté contre un FAUX Discord en mémoire et un vrai PostgreSQL : aucune de ces vérifications n'a été faite avec un vrai serveur Discord.
 */
const CAPITAINE = FINANCE_ROLES[0].id;
const OFFICIER = FINANCE_ROLES[1].id;
const RECRUE = RECRUIT_ROLE.id;

let env: Env;
beforeEach(async () => {
  env = await setupPhase3();
});

const now = () => env.deps.now();
const daysAgo = (n: number) => new Date(now().getTime() - n * 86_400_000);
const userId = async (discordId: string) => (await env.deps.prisma.user.findUniqueOrThrow({ where: { discordId } })).id;
const perms = async (roleId: string) =>
  (await env.deps.prisma.rolePermission.findMany({ where: { roleId } })).map((p) => p.permission).sort();

/** Ajoute les trois rôles RÉELS au faux serveur (Recrue en bas de l'échelle, position 10). */
function addRealRoles(opts: { recruit?: boolean } = {}) {
  env.fake.addRole(CAPITAINE, 'Capitaine', 30);
  env.fake.addRole(OFFICIER, 'Officier', 35);
  if (opts.recruit !== false) env.fake.addRole(RECRUE, 'Recrue', 10);
}

const getRoles = (s: LoginResult | null) => handleGetFinanceRoles(env.deps, request('/api/admin/finance-roles', s ? call(s) : {}));
const applyManagers = (s: LoginResult | null) =>
  handleApplyFinanceRoles(env.deps, request('/api/admin/finance-roles', { method: 'POST', ...(s ? call(s) : {}), body: {} }));
const applyRecruit = (s: LoginResult | null, body: unknown = { confirm: true }, extra: Parameters<typeof request>[1] = {}) =>
  handleApplyRecruitRole(env.deps, request('/api/admin/recruit-role', { method: 'POST', ...(s ? call(s) : {}), body, ...extra }));
const lb = (s: LoginResult | null) => handleFinanceLeaderboard(env.deps, request('/api/finance/leaderboard', s ? call(s) : {}));
const dash = (s: LoginResult | null) => handleClanFinance(env.deps, request('/api/finance/dashboard', s ? call(s) : {}));

async function post(
  s: LoginResult,
  discordId: string,
  kind: 'CONTRIBUTION' | 'EXPENSE',
  amount: string,
  over: Record<string, unknown> = {},
) {
  const id = await userId(discordId);
  return handleRecordContribution(
    env.deps,
    request(`/api/contributions/members/${id}`, {
      method: 'POST',
      ...call(s),
      body: { kind, amount, contributedAt: iso(daysAgo(1)), idempotencyKey: newKey(), ...over },
    }),
    id,
  );
}
async function fiche(s: LoginResult, discordId: string, qs = '') {
  const id = await userId(discordId);
  return handleMemberContributions(env.deps, request(`/api/contributions/members/${id}${qs}`, call(s)), id);
}
const correct = (s: LoginResult, id: string, body: Record<string, unknown>) =>
  handleCorrectContribution(env.deps, request(`/api/contributions/${id}`, { method: 'PATCH', ...call(s), body }), id);
const cancel = (s: LoginResult, id: string, body: Record<string, unknown>) =>
  handleCancelContribution(env.deps, request(`/api/contributions/${id}/cancel`, { method: 'POST', ...call(s), body }), id);

interface Recruit {
  id: string;
  inGuild: boolean;
  discordName: string | null;
  missing: string[];
  expected: string[];
  incompatible: string[];
}
interface FicheBody {
  summary: { finance: { earned: string; spent: string; net: string; ratio: string | null; status: string } };
  history?: unknown;
  capabilities: { canCreate: boolean; canCorrect: boolean };
}

/** Le fondateur applique Capitaine/Officier (comportement existant) puis la Recrue (nouvelle confirmation explicite). */
async function configured() {
  addRealRoles();
  const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
  expect((await applyManagers(fondateur.session)).status).toBe(200);
  expect((await applyRecruit(fondateur.session)).status).toBe(200);
  return fondateur;
}

describe('rôle Recrue — identifiant, permissions et lecture seule stricte', () => {
  it('identifiants officiels et jeu de permissions : lecture uniquement, sans historique détaillé ni administration', () => {
    expect(RECRUIT_ROLE.id).toBe('1571926243769581578');
    expect(FINANCE_ROLES.map((r) => r.id)).toEqual(['1571924444367028272', '1571926147065847938']);
    expect([...FINANCE_READER_PERMISSIONS].sort()).toEqual(
      ['contributions.leaderboard.view', 'contributions.view', 'dashboard.view', 'members.view'].sort(),
    );
    for (const forbidden of [
      'contributions.create',
      'contributions.correct',
      'contributions.history.view',
      'members.details.view',
      'admin.access',
    ]) {
      expect(FINANCE_READER_PERMISSIONS).not.toContain(forbidden);
    }
    // Les permissions des responsables sont un sur-ensemble : la Recrue n'a rien de plus qu'eux.
    for (const k of FINANCE_READER_PERMISSIONS) expect(FINANCE_MANAGER_PERMISSIONS).toContain(k);
  });

  it('pages visibles : tableau de bord, membres, classement, finances — ni annonces, ni profil, ni administration', () => {
    const pages = visibleRoutes(new Set(FINANCE_READER_PERMISSIONS)).map((r) => r.href);
    // '/aide' (phase 7.1) est ouverte à tout membre connecté et ne donne aucun droit.
    // '/en-partie' (phase 13.6) n'exige que `dashboard.view` : outils locaux (minuteurs, heure du clan), aucun droit ni donnée privée.
    // '/notifications' (centre de notifications personnel) n'exige aussi que `dashboard.view` : aucun droit ni donnée d'autrui.
    expect(pages.filter((p) => p !== '/aide' && p !== '/en-partie' && p !== '/notifications')).toEqual([
      '/tableau-de-bord',
      '/membres',
      '/classement',
      '/finances',
    ]);
    expect(pages).toContain('/aide');
  });
});

describe('administration — vérification, confirmation explicite, application', () => {
  it('le panneau affiche l’état des trois rôles ; Recrue absente du serveur → « absent », rien d’appliqué', async () => {
    addRealRoles({ recruit: false });
    const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
    const state = await json<{ roles: { id: string }[]; recruit: Recruit }>(await getRoles(fondateur.session));
    expect(state.roles.map((r) => r.id)).toEqual([CAPITAINE, OFFICIER]); // contrat existant inchangé
    expect(state.recruit).toMatchObject({ id: RECRUE, inGuild: false, discordName: null, missing: [], incompatible: [] });
    expect(state.recruit.expected.sort()).toEqual([...FINANCE_READER_PERMISSIONS].sort());
    const res = await json<{ result: { status: string } }>(await applyRecruit(fondateur.session));
    expect(res.result.status).toBe('absent');
    expect(await perms(RECRUE)).toEqual([]);
  });

  it('rôle présent : état « à configurer » puis application exacte (4 permissions de lecture), idempotente, auditée', async () => {
    addRealRoles();
    const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
    const before = await json<{ recruit: Recruit }>(await getRoles(fondateur.session));
    expect(before.recruit).toMatchObject({ inGuild: true, discordName: 'Recrue', incompatible: [] });
    expect(before.recruit.missing.sort()).toEqual([...FINANCE_READER_PERMISSIONS].sort());
    const res = await json<{ result: { status: string; added: string[]; removed: string[] }; recruit: Recruit }>(
      await applyRecruit(fondateur.session),
    );
    expect(res.result.status).toBe('applied');
    expect(res.result.removed).toEqual([]);
    expect(await perms(RECRUE)).toEqual([...FINANCE_READER_PERMISSIONS].sort());
    expect(res.recruit.missing).toEqual([]);
    const again = await json<{ result: { status: string } }>(await applyRecruit(fondateur.session));
    expect(again.result.status).toBe('unchanged');
    expect(await env.deps.prisma.auditLog.count({ where: { action: 'finance_role.recruit_applied' } })).toBe(1);
  });

  it('confirmation explicite obligatoire : sans corps, sans « confirm », « confirm » faux ou champ inconnu → refus, rien n’est appliqué', async () => {
    addRealRoles();
    const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
    expect((await applyRecruit(fondateur.session, {})).status).toBe(400);
    expect((await applyRecruit(fondateur.session, { confirm: false })).status).toBe(422);
    expect((await applyRecruit(fondateur.session, { confirm: 'oui' })).status).toBe(400);
    expect((await applyRecruit(fondateur.session, { confirm: true, permissions: ['contributions.create'] })).status).toBe(400);
    expect((await applyRecruit(fondateur.session, { confirm: true, roleId: CAPITAINE })).status).toBe(400);
    expect((await applyRecruit(fondateur.session, { confirm: true }, {})).status).toBe(200); // contrôle positif
    const noJson = await handleApplyRecruitRole(
      env.deps,
      request('/api/admin/recruit-role', {
        method: 'POST',
        ...call(fondateur.session),
        body: '{"confirm":true}',
        contentType: 'text/plain',
      }),
    );
    expect(noJson.status).toBe(415);
    expect(await perms(RECRUE)).toEqual([...FINANCE_READER_PERMISSIONS].sort());
  });

  it('accès réservé : 401 sans session ; 403 pour membre, Capitaine, Officier et Recrue réels (Recrue dotée de ses droits de lecture) ; CSRF et origine exigés', async () => {
    addRealRoles();
    const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
    expect((await applyManagers(fondateur.session)).status).toBe(200);
    expect((await applyRecruit(null)).status).toBe(401);
    expect((await applyRecruit(fondateur.session)).status).toBe(200); // la Recrue doit avoir des droits pour pouvoir se connecter
    const staff = [
      await member(env, 'membre', [C.MEMBRE]),
      await member(env, 'capitaine', [CAPITAINE]),
      await member(env, 'officier', [OFFICIER]),
      await member(env, 'recrue', [RECRUE]),
    ];
    for (const m of staff) expect((await applyRecruit(m.session)).status).toBe(403);
    expect((await applyRecruit(fondateur.session, { confirm: true }, { csrf: 'faux' })).status).toBe(403);
    expect((await applyRecruit(fondateur.session, { confirm: true }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await applyRecruit(fondateur.session, { confirm: true }, { origin: null })).status).toBe(403);
    expect(await perms(RECRUE)).toEqual([...FINANCE_READER_PERMISSIONS].sort()); // inchangé par toutes ces tentatives
  });

  it('rôle homonyme (nom « Recrue », autre identifiant) ignoré ; rôle géré par une intégration refusé', async () => {
    env.fake.addRole('1571999999999999997', 'Recrue', 10);
    const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
    const res = await json<{ result: { status: string } }>(await applyRecruit(fondateur.session));
    expect(res.result.status).toBe('absent');
    expect(await perms('1571999999999999997')).toEqual([]);
    expect(await perms(RECRUE)).toEqual([]);
    env.fake.addRole(RECRUE, 'Recrue', 10);
    env.fake.roles.get(RECRUE)!.managed = true;
    const managed = await json<{ result: { status: string } }>(await applyRecruit(fondateur.session));
    expect(managed.result.status).toBe('managed');
    expect(await perms(RECRUE)).toEqual([]);
  });

  it('Discord indisponible : 503 et aucune modification', async () => {
    addRealRoles();
    const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
    env.fake.down = true;
    env.advance(11_000);
    const r = await applyRecruit(fondateur.session);
    expect([503]).toContain(r.status);
    env.fake.down = false;
    expect(await perms(RECRUE)).toEqual([]);
  });

  it('un responsable n’ayant pas la hiérarchie sur le rôle ne peut pas l’appliquer ; un rôle placé au-dessus de l’acteur est refusé', async () => {
    env.fake.addRole(CAPITAINE, 'Capitaine', 30);
    env.fake.addRole(OFFICIER, 'Officier', 35);
    env.fake.addRole(RECRUE, 'Recrue', 45); // au-dessus du fondateur (40)
    const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
    const res = await json<{ result: { status: string } }>(await applyRecruit(fondateur.session));
    expect(res.result.status).toBe('hierarchy');
    expect(await perms(RECRUE)).toEqual([]);
  });

  it('permissions incompatibles déjà attribuées à la Recrue : signalées, refus sans confirmation de retrait, retrait + ajout sur confirmation', async () => {
    addRealRoles();
    await env.deps.prisma.discordRole.upsert({
      where: { id: RECRUE },
      create: { id: RECRUE, name: 'Recrue', position: 10 },
      update: {},
    });
    const seeded = [
      'contributions.create',
      'contributions.correct',
      'contributions.history.view',
      'members.details.view',
      'announcements.view',
      'profile.update',
    ];
    await env.deps.prisma.rolePermission.createMany({ data: seeded.map((permission) => ({ roleId: RECRUE, permission })) });
    const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
    const state = await json<{ recruit: Recruit }>(await getRoles(fondateur.session));
    expect(state.recruit.incompatible.sort()).toEqual(
      ['contributions.correct', 'contributions.create', 'contributions.history.view', 'members.details.view', 'profile.update'].sort(),
    );
    // Sans confirmation de retrait : rien n'est modifié.
    const refused = await json<{ result: { status: string; incompatible: string[] } }>(
      await applyRecruit(fondateur.session, { confirm: true }),
    );
    expect(refused.result.status).toBe('incompatible');
    expect(refused.result.incompatible.length).toBe(5);
    expect(await perms(RECRUE)).toEqual([...seeded].sort());
    // Avec confirmation : écritures retirées, lecture ajoutée, permission ordinaire tolérée conservée.
    const ok = await json<{ result: { status: string; removed: string[] }; recruit: Recruit }>(
      await applyRecruit(fondateur.session, { confirm: true, removeIncompatible: true }),
    );
    expect(ok.result.status).toBe('applied');
    expect(ok.result.removed.length).toBe(5);
    expect(await perms(RECRUE)).toEqual([...FINANCE_READER_PERMISSIONS, 'announcements.view'].sort());
    expect(ok.recruit.incompatible).toEqual([]);
    expect(await env.deps.prisma.auditLog.count({ where: { action: 'finance_role.recruit_applied' } })).toBe(1);
  });

  it('les permissions existantes des Capitaines et Officiers restent strictement inchangées par l’application de la Recrue', async () => {
    addRealRoles();
    const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
    expect((await applyManagers(fondateur.session)).status).toBe(200);
    const snap = { c: await perms(CAPITAINE), o: await perms(OFFICIER) };
    expect(snap.c).toEqual([...FINANCE_MANAGER_PERMISSIONS].sort());
    expect(snap.o).toEqual(snap.c);
    expect((await applyRecruit(fondateur.session, { confirm: true, removeIncompatible: true })).status).toBe(200);
    expect(await perms(CAPITAINE)).toEqual(snap.c);
    expect(await perms(OFFICIER)).toEqual(snap.o);
    // Et l'inverse : réappliquer les responsables ne touche pas la Recrue.
    const recrueBefore = await perms(RECRUE);
    expect((await applyManagers(fondateur.session)).status).toBe(200);
    expect(await perms(RECRUE)).toEqual(recrueBefore);
  });
});

describe('Recrue seule — lecture seule, y compris sur sa propre fiche', () => {
  it('sans configuration par le fondateur, la Recrue n’a AUCUN droit (rien n’est automatique)', async () => {
    addRealRoles();
    env.fake.addMember({ id: '820000000000009999', username: 'recrue-brute', roles: [RECRUE] });
    const s = await login(env, '820000000000009999');
    expect(s.cookie).toBeNull();
  });

  it('consulte les finances de tous (rapporté, dépensé, net, ratio), le classement, le tableau de bord et la liste des membres ; pas d’historique ni de commentaires', async () => {
    const fondateur = await configured();
    const capitaine = await member(env, 'capitaine', [CAPITAINE]);
    const joueur = await member(env, 'joueur', [C.MEMBRE]);
    const recrue = await member(env, 'recrue', [RECRUE]);
    await post(capitaine.session, joueur.id, 'CONTRIBUTION', '3000', { comment: 'commentaire-interne-xyz' });
    await post(capitaine.session, joueur.id, 'EXPENSE', '1000', { comment: 'commentaire-interne-abc' });
    await post(capitaine.session, recrue.id, 'EXPENSE', '10').catch(() => undefined); // même rang/hiérarchie : peu importe

    const f = await fiche(recrue.session, joueur.id);
    expect(f.status).toBe(200);
    const body = await json<FicheBody>(f);
    expect(body.summary.finance).toMatchObject({ earned: '3000', spent: '1000', net: '2000', ratio: '3.0000', status: 'profitable' });
    expect(body.history).toBeFalsy();
    expect(JSON.stringify(body)).not.toMatch(/commentaire-interne|recordedBy|motif|reason/);
    expect(body.capabilities).toEqual({ canCreate: false, canCorrect: false });
    // Même avec un paramètre d'historique, rien de plus.
    const withHistory = JSON.stringify(await json(await fiche(recrue.session, joueur.id, '?page=1&pageSize=50&kind=EXPENSE')));
    expect(withHistory).not.toMatch(/commentaire-interne|recordedBy|"items"/);

    const board = await lb(recrue.session);
    expect(board.status).toBe(200);
    const boardText = JSON.stringify(await json(board));
    expect(boardText).toContain('joueur');
    expect(boardText).not.toMatch(/commentaire-interne|recordedBy|discordId/);
    const d = await dash(recrue.session);
    expect(d.status).toBe(200);
    expect(JSON.stringify(await json(d))).not.toMatch(/commentaire-interne|recordedBy|"(?:caisse|solde|treasury|balance)"/i);
    expect((await handleListMembers(env.deps, request('/api/members', call(recrue.session)))).status).toBe(200);
    expect((await handleDashboard(env.deps, request('/api/dashboard', call(recrue.session)))).status).toBe(200);
    // Sa propre fiche : consultation permise, aucune action d'écriture proposée.
    const own = await json<FicheBody>(await fiche(recrue.session, recrue.id));
    expect(own.capabilities).toEqual({ canCreate: false, canCorrect: false });
    expect(fondateur.id).toBeTruthy();
  });

  it('toute écriture directe par l’API est refusée (403) : création des deux catégories, correction, annulation — sur soi-même comme sur autrui', async () => {
    await configured();
    const capitaine = await member(env, 'capitaine', [CAPITAINE]);
    const joueur = await member(env, 'joueur', [C.MEMBRE]);
    const recrue = await member(env, 'recrue', [RECRUE]);
    const tx = await json<{ contribution: { id: string } }>(await post(capitaine.session, joueur.id, 'EXPENSE', '300'));
    const before = await env.deps.prisma.contribution.count();
    for (const target of [recrue.id, joueur.id, capitaine.id]) {
      for (const kind of ['CONTRIBUTION', 'EXPENSE'] as const) {
        expect({ target, kind, s: (await post(recrue.session, target, kind, '5')).status }).toEqual({ target, kind, s: 403 });
      }
    }
    expect((await correct(recrue.session, tx.contribution.id, { amount: '1', reason: 'falsification', expectedVersion: 1 })).status).toBe(
      403,
    );
    expect((await cancel(recrue.session, tx.contribution.id, { reason: 'falsification', expectedVersion: 1 })).status).toBe(403);
    expect(await env.deps.prisma.contribution.count()).toBe(before);
    const row = await env.deps.prisma.contribution.findUniqueOrThrow({ where: { id: tx.contribution.id } });
    expect(row.amount.toFixed(0)).toBe('300');
    expect(row.version).toBe(1);
    expect(await env.deps.prisma.contributionRevision.count()).toBe(0);
    // Aucune route d'administration non plus.
    expect((await getRoles(recrue.session)).status).toBe(403);
    expect((await applyManagers(recrue.session)).status).toBe(403);
    expect((await applyRecruit(recrue.session)).status).toBe(403);
  });

  it('on ne peut pas donner la permission d’écriture à la Recrue en contournant : même si un droit d’écriture est ajouté, la règle « pas sur soi-même » demeure', async () => {
    await configured();
    await env.deps.prisma.rolePermission.create({ data: { roleId: RECRUE, permission: 'contributions.create' } });
    const recrue = await member(env, 'recrue', [RECRUE]);
    expect((await post(recrue.session, recrue.id, 'EXPENSE', '5')).status).toBe(403);
  });
});

describe('Recrue combinée à un rôle financier — les droits s’additionnent, la Recrue n’est jamais un refus', () => {
  it('Recrue + Capitaine / Recrue + Officier : mêmes droits d’écriture que le responsable seul ; hiérarchie inchangée', async () => {
    await configured();
    const joueur = await member(env, 'joueur', [C.MEMBRE]);
    const recruesSeule = await member(env, 'recrue2', [RECRUE]);
    for (const [name, roles] of [
      ['rc', [RECRUE, CAPITAINE]],
      ['ro', [RECRUE, OFFICIER]],
      ['cr', [CAPITAINE, RECRUE]],
    ] as const) {
      const m = await member(env, name, [...roles]);
      expect((await post(m.session, joueur.id, 'EXPENSE', '11')).status).toBe(201);
      expect((await post(m.session, joueur.id, 'CONTRIBUTION', '22')).status).toBe(201);
      expect((await fiche(m.session, joueur.id)).status).toBe(200);
      expect((await lb(m.session)).status).toBe(200);
      // Hiérarchie : jamais sur soi-même, ni sur un rang égal ou supérieur.
      expect((await post(m.session, m.id, 'EXPENSE', '1')).status).toBe(403);
      const view = await json<FicheBody>(await fiche(m.session, joueur.id));
      expect(view.capabilities.canCreate).toBe(true);
    }
    // Une Recrue peut être la cible d'un responsable (rang inférieur) mais pas l'auteur.
    const cap = await member(env, 'cap', [CAPITAINE]);
    expect((await post(cap.session, recruesSeule.id, 'EXPENSE', '9')).status).toBe(201);
    expect((await post(recruesSeule.session, joueur.id, 'EXPENSE', '9')).status).toBe(403);
  });

  it('Recrue + Fondateur (tous droits) : rien n’est retiré', async () => {
    await configured();
    const joueur = await member(env, 'joueur', [C.MEMBRE]);
    const f = await member(env, 'fond2', [RECRUE, C.FONDATEUR]);
    expect((await post(f.session, joueur.id, 'EXPENSE', '5')).status).toBe(201);
    expect((await getRoles(f.session)).status).toBe(200);
  });

  it('session active : le Capitaine perd son rôle sur Discord mais garde « Recrue » → écriture refusée, lecture conservée, session toujours valide', async () => {
    await configured();
    const joueur = await member(env, 'joueur', [C.MEMBRE]);
    const m = await member(env, 'rc', [RECRUE, CAPITAINE]);
    expect((await post(m.session, joueur.id, 'EXPENSE', '10')).status).toBe(201);
    env.fake.members.get(m.id)!.roles = [RECRUE];
    env.advance(11_000); // fraîcheur d'une donnée sensible : 10 s
    expect((await post(m.session, joueur.id, 'EXPENSE', '10')).status).toBe(403);
    expect((await post(m.session, joueur.id, 'CONTRIBUTION', '10')).status).toBe(403);
    expect((await fiche(m.session, joueur.id)).status).toBe(200);
    expect((await lb(m.session)).status).toBe(200);
    expect((await dash(m.session)).status).toBe(200);
    const view = await json<FicheBody>(await fiche(m.session, joueur.id));
    expect(view.capabilities).toEqual({ canCreate: false, canCorrect: false });
    expect(view.history).toBeFalsy(); // l'historique détaillé disparaît avec le rôle Capitaine
    expect(await env.deps.prisma.contribution.count()).toBe(1);
  });

  it('session active : la Recrue perd son rôle mais garde Capitaine → rien ne change pour l’écriture (pas de refus global)', async () => {
    await configured();
    const joueur = await member(env, 'joueur', [C.MEMBRE]);
    const m = await member(env, 'rc', [RECRUE, CAPITAINE]);
    env.fake.members.get(m.id)!.roles = [CAPITAINE];
    env.advance(11_000);
    expect((await post(m.session, joueur.id, 'EXPENSE', '10')).status).toBe(201);
    expect((await fiche(m.session, joueur.id)).status).toBe(200);
  });

  it('la Recrue seule qui reçoit le rôle Capitaine pendant sa session gagne l’écriture dès la vérification suivante, et la reperd au retrait', async () => {
    await configured();
    const joueur = await member(env, 'joueur', [C.MEMBRE]);
    const m = await member(env, 'recrue', [RECRUE]);
    expect((await post(m.session, joueur.id, 'EXPENSE', '10')).status).toBe(403);
    env.fake.members.get(m.id)!.roles = [RECRUE, CAPITAINE];
    env.advance(11_000);
    expect((await post(m.session, joueur.id, 'EXPENSE', '10')).status).toBe(201);
    env.fake.members.get(m.id)!.roles = [RECRUE];
    env.advance(11_000);
    expect((await post(m.session, joueur.id, 'EXPENSE', '10')).status).toBe(403);
  });

  it('Discord injoignable : la Recrue n’obtient aucun privilège supplémentaire et l’écriture est refusée (jamais de droits non vérifiés)', async () => {
    await configured();
    const joueur = await member(env, 'joueur', [C.MEMBRE]);
    const m = await member(env, 'rc', [RECRUE, CAPITAINE]);
    env.fake.down = true;
    env.advance(11_000);
    const r = await post(m.session, joueur.id, 'EXPENSE', '10');
    expect([401, 403, 503]).toContain(r.status);
    env.fake.down = false;
    expect(await env.deps.prisma.contribution.count()).toBe(0);
  });

  it('retrait d’une permission de la Recrue en base : effet immédiat (aucune permission figée dans la session)', async () => {
    await configured();
    const joueur = await member(env, 'joueur', [C.MEMBRE]);
    const recrue = await member(env, 'recrue', [RECRUE]);
    expect((await lb(recrue.session)).status).toBe(200);
    await env.deps.prisma.rolePermission.deleteMany({ where: { roleId: RECRUE, permission: 'contributions.leaderboard.view' } });
    expect((await lb(recrue.session)).status).toBe(403);
    expect((await fiche(recrue.session, joueur.id)).status).toBe(200); // le reste demeure
  });
});

describe('non-régression financière avec la Recrue', () => {
  it('les montants affichés à la Recrue sont exactement ceux des transactions actives (corrections et annulations incluses)', async () => {
    await configured();
    const officier = await member(env, 'officier', [OFFICIER]);
    const capitaine = await member(env, 'capitaine', [CAPITAINE]);
    const joueur = await member(env, 'joueur', [C.MEMBRE]);
    const recrue = await member(env, 'recrue', [RECRUE]);
    const a = await json<{ contribution: { id: string } }>(await post(capitaine.session, joueur.id, 'CONTRIBUTION', '1000'));
    const b = await json<{ contribution: { id: string } }>(await post(capitaine.session, joueur.id, 'EXPENSE', '600'));
    const c = await json<{ contribution: { id: string } }>(await post(capitaine.session, joueur.id, 'EXPENSE', '50'));
    expect(
      (await correct(officier.session, b.contribution.id, { amount: '400', reason: 'erreur de saisie', expectedVersion: 1 })).status,
    ).toBe(200);
    expect((await cancel(officier.session, c.contribution.id, { reason: 'saisie en double', expectedVersion: 1 })).status).toBe(200);
    expect(
      (await correct(officier.session, a.contribution.id, { amount: '1200', reason: 'complément constaté', expectedVersion: 1 })).status,
    ).toBe(200);
    const v = await json<FicheBody>(await fiche(recrue.session, joueur.id));
    expect(v.summary.finance).toMatchObject({ earned: '1200', spent: '400', net: '800', ratio: '3.0000' });
    const board = await json<{ entries: { displayName: string; earned: string; spent: string; net: string }[] }>(await lb(recrue.session));
    expect(board.entries.find((e) => e.displayName === 'joueur')).toMatchObject({ earned: '1200', spent: '400', net: '800' });
  });
});
