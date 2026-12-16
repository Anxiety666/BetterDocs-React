import { beforeEach, describe, expect, it } from 'vitest';
import { FINANCE_MANAGER_PERMISSIONS, FINANCE_ROLES } from '@robrun/core';
import {
  handleCancelContribution,
  handleCorrectContribution,
  handleMemberContributions,
  handleRecordContribution,
} from '@/server/handlers/contributions';
import { handleApplyFinanceRoles, handleClanFinance, handleFinanceLeaderboard, handleGetFinanceRoles } from '@/server/handlers/finance';
import { C, call, iso, json, member, newKey, request, setupPhase3, type Env, type LoginResult } from './phase3-helpers';

const CAPITAINE_REEL = FINANCE_ROLES[0].id;
const OFFICIER_REEL = FINANCE_ROLES[1].id;

let env: Env;
beforeEach(async () => {
  env = await setupPhase3();
});

const now = () => env.deps.now();
const daysAgo = (n: number) => new Date(now().getTime() - n * 86_400_000);
const userId = async (discordId: string) => (await env.deps.prisma.user.findUniqueOrThrow({ where: { discordId } })).id;

/** Ajoute les deux rôles RÉELS au faux serveur Discord (position 30 et 35 : sous le fondateur à 40). */
function addRealRolesToGuild() {
  env.fake.addRole(CAPITAINE_REEL, 'Capitaine', 30);
  env.fake.addRole(OFFICIER_REEL, 'Officier', 35);
}
const perms = async (roleId: string) =>
  (await env.deps.prisma.rolePermission.findMany({ where: { roleId } })).map((p) => p.permission).sort();

const getRoles = (s: LoginResult | null) => handleGetFinanceRoles(env.deps, request('/api/admin/finance-roles', s ? call(s) : {}));
const applyRoles = (s: LoginResult | null, extra: Parameters<typeof request>[1] = {}) =>
  handleApplyFinanceRoles(env.deps, request('/api/admin/finance-roles', { method: 'POST', ...(s ? call(s) : {}), body: {}, ...extra }));
const lb = (s: LoginResult | null, qs = '') =>
  handleFinanceLeaderboard(env.deps, request(`/api/finance/leaderboard${qs}`, s ? call(s) : {}));
const dash = (s: LoginResult | null, qs = '') => handleClanFinance(env.deps, request(`/api/finance/dashboard${qs}`, s ? call(s) : {}));

async function post(
  s: LoginResult | null,
  discordId: string,
  kind: 'CONTRIBUTION' | 'EXPENSE' | undefined,
  amount: string,
  over: Record<string, unknown> = {},
  extra: Parameters<typeof request>[1] = {},
) {
  const id = await userId(discordId);
  return handleRecordContribution(
    env.deps,
    request(`/api/contributions/members/${id}`, {
      method: 'POST',
      ...(s ? call(s) : {}),
      body: { ...(kind ? { kind } : {}), amount, contributedAt: iso(daysAgo(1)), idempotencyKey: newKey(), ...over },
      ...extra,
    }),
    id,
  );
}
async function fiche(s: LoginResult | null, discordId: string, qs = '') {
  const id = await userId(discordId);
  return handleMemberContributions(env.deps, request(`/api/contributions/members/${id}${qs}`, s ? call(s) : {}), id);
}
const correct = (s: LoginResult, id: string, body: Record<string, unknown>) =>
  handleCorrectContribution(env.deps, request(`/api/contributions/${id}`, { method: 'PATCH', ...call(s), body }), id);
const cancel = (s: LoginResult, id: string, body: Record<string, unknown>) =>
  handleCancelContribution(env.deps, request(`/api/contributions/${id}/cancel`, { method: 'POST', ...call(s), body }), id);

interface Fiche {
  summary: {
    total: string;
    count: number;
    finance: {
      earned: string;
      spent: string;
      net: string;
      ratioKind: string;
      ratio: string | null;
      status: string;
      contributionCount: number;
      expenseCount: number;
    };
    lastExpense: { amount: string } | null;
  };
  profitRank: number | null;
  history: { items: { id: string; kind: string; amount: string; status: string }[]; total: number };
  capabilities: { canCreate: boolean; canCorrect: boolean };
}
interface Lb {
  sort: string;
  entries: {
    rank: number;
    displayName: string;
    earned: string;
    spent: string;
    net: string;
    ratio: string | null;
    ratioKind: string;
    status: string;
    contributionCount: number;
  }[];
  total: number;
  unclassified: { total: number; entries: { displayName: string }[] };
  summary: {
    earned: string;
    spent: string;
    net: string;
    ratioKind: string;
    ratio: string | null;
    profitable: number;
    balanced: number;
    deficit: number;
    unclassified: number;
    contributionCount: number;
    expenseCount: number;
  };
}
const names = (b: Lb) => b.entries.map((e) => `${e.rank}:${e.displayName}`);

/** Fondateur applique les rôles réels ; renvoie le fondateur et une session Capitaine + une session Officier RÉELS. */
async function realStaff() {
  addRealRolesToGuild();
  const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
  const res = await applyRoles(fondateur.session);
  expect(res.status).toBe(200);
  const capitaine = await member(env, 'capitaine', [CAPITAINE_REEL]);
  const officier = await member(env, 'officier', [OFFICIER_REEL]);
  return { fondateur, capitaine, officier };
}

describe('rôles financiers réels — vérification sur le serveur configuré, puis application explicite', () => {
  it('seul un administrateur habilité (admin.access + permissions.manage) peut consulter ou appliquer ; 401 sans session', async () => {
    addRealRolesToGuild();
    expect((await getRoles(null)).status).toBe(401);
    expect((await applyRoles(null)).status).toBe(401);
    for (const roles of [[C.MEMBRE], [C.CAPITAINE], [C.VIEW]]) {
      const m = await member(env, `u${roles[0]!.slice(-2)}`, roles);
      expect((await getRoles(m.session)).status).toBe(403);
      expect((await applyRoles(m.session)).status).toBe(403);
    }
    expect(await perms(CAPITAINE_REEL)).toEqual([]);
  });

  it('rôles absents du serveur configuré : rien n’est appliqué (statut « absent »), aucun droit créé', async () => {
    const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
    const state = await json<{ roles: { id: string; inGuild: boolean; missing: string[] }[] }>(await getRoles(fondateur.session));
    expect(state.roles.map((r) => [r.id, r.inGuild])).toEqual([
      [CAPITAINE_REEL, false],
      [OFFICIER_REEL, false],
    ]);
    const res = await json<{ results: { id: string; status: string }[] }>(await applyRoles(fondateur.session));
    expect(res.results.map((r) => r.status)).toEqual(['absent', 'absent']);
    expect(await perms(CAPITAINE_REEL)).toEqual([]);
    expect(await perms(OFFICIER_REEL)).toEqual([]);
  });

  it('un seul des deux rôles existe : seul celui-là est configuré', async () => {
    env.fake.addRole(OFFICIER_REEL, 'Officier', 35);
    const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
    const res = await json<{ results: { id: string; status: string }[] }>(await applyRoles(fondateur.session));
    expect(res.results.map((r) => r.status)).toEqual(['absent', 'applied']);
    expect(await perms(CAPITAINE_REEL)).toEqual([]);
    expect((await perms(OFFICIER_REEL)).length).toBeGreaterThan(0);
  });

  it('un rôle homonyme (même nom, autre identifiant) n’est jamais reconnu : seuls les identifiants comptent', async () => {
    env.fake.addRole('1571999999999999999', 'Capitaine', 30);
    env.fake.addRole('1571999999999999998', 'Officier', 35);
    const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
    const res = await json<{ results: { status: string }[] }>(await applyRoles(fondateur.session));
    expect(res.results.map((r) => r.status)).toEqual(['absent', 'absent']);
    expect(await perms('1571999999999999999')).toEqual([]);
  });

  it('rôle géré par une intégration : refusé', async () => {
    env.fake.addRole(CAPITAINE_REEL, 'Capitaine', 30);
    env.fake.roles.get(CAPITAINE_REEL)!.managed = true;
    const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
    const res = await json<{ results: { status: string }[] }>(await applyRoles(fondateur.session));
    expect(res.results[0]!.status).toBe('managed');
    expect(await perms(CAPITAINE_REEL)).toEqual([]);
  });

  it('applique EXACTEMENT les mêmes permissions aux deux rôles, sans aucune permission d’administration ; idempotent ; audité', async () => {
    addRealRolesToGuild();
    const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
    const res = await json<{ results: { status: string }[]; roles: { missing: string[]; inGuild: boolean }[] }>(
      await applyRoles(fondateur.session),
    );
    expect(res.results.map((r) => r.status)).toEqual(['applied', 'applied']);
    expect(res.roles.every((r) => r.inGuild && r.missing.length === 0)).toBe(true);
    const a = await perms(CAPITAINE_REEL);
    const b = await perms(OFFICIER_REEL);
    expect(a).toEqual(b);
    expect(a).toEqual([...FINANCE_MANAGER_PERMISSIONS].sort());
    for (const k of ['admin.access', 'permissions.manage', 'audit.view', 'settings.manage', 'bot.status.view']) expect(a).not.toContain(k);
    // Second passage : rien à ajouter.
    const again = await json<{ results: { status: string }[] }>(await applyRoles(fondateur.session));
    expect(again.results.map((r) => r.status)).toEqual(['unchanged', 'unchanged']);
    expect((await env.deps.prisma.auditLog.findMany({ where: { action: 'finance_role.applied' } })).length).toBe(2);
  });

  it('mode ajout : une permission déjà détenue en plus n’est jamais retirée', async () => {
    addRealRolesToGuild();
    await env.deps.prisma.discordRole.create({ data: { id: OFFICIER_REEL, name: 'Officier', position: 35 } });
    await env.deps.prisma.rolePermission.create({ data: { roleId: OFFICIER_REEL, permission: 'announcements.create' } });
    const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
    await applyRoles(fondateur.session);
    expect(await perms(OFFICIER_REEL)).toContain('announcements.create');
  });

  it('un acteur ne peut pas appliquer à un rôle placé au-dessus de lui (hiérarchie) ni sans détenir lui-même ces droits', async () => {
    addRealRolesToGuild();
    // Délégué : admin + gestion des permissions, mais ne détient pas les permissions financières.
    const DELEGUE = '740000000000000001';
    env.fake.addRole(DELEGUE, 'Délégué', 50);
    await env.deps.prisma.discordRole.create({ data: { id: DELEGUE, name: 'Délégué', position: 50 } });
    await env.deps.prisma.rolePermission.createMany({
      data: ['admin.access', 'permissions.manage'].map((permission) => ({ roleId: DELEGUE, permission })),
    });
    const d = await member(env, 'delegue', [DELEGUE]);
    const res = await json<{ results: { status: string }[] }>(await applyRoles(d.session));
    expect(res.results.map((r) => r.status)).toEqual(['elevation', 'elevation']);
    expect(await perms(CAPITAINE_REEL)).toEqual([]);
  });

  it('Discord injoignable : 503, aucune modification', async () => {
    addRealRolesToGuild();
    const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
    env.fake.down = true;
    const res = await applyRoles(fondateur.session);
    env.fake.down = false;
    expect([503]).toContain(res.status);
    expect(await perms(CAPITAINE_REEL)).toEqual([]);
  });
});

describe('Capitaine et Officier réels — mêmes droits financiers, enregistrement des deux catégories', () => {
  it('chacun peut enregistrer de l’argent rapporté ET de l’argent dépensé pour un membre ordinaire', async () => {
    const { capitaine, officier } = await realStaff();
    const joueur = await member(env, 'joueur', [C.MEMBRE]);
    for (const staff of [capitaine, officier]) {
      expect((await post(staff.session, joueur.id, 'CONTRIBUTION', '1000')).status).toBe(201);
      expect((await post(staff.session, joueur.id, 'EXPENSE', '400')).status).toBe(201);
    }
    const f = await json<Fiche>(await fiche(capitaine.session, joueur.id));
    expect(f.summary.finance).toMatchObject({
      earned: '2000',
      spent: '800',
      net: '1200',
      ratio: '2.5000',
      status: 'profitable',
      contributionCount: 2,
      expenseCount: 2,
    });
    expect(f.capabilities).toMatchObject({ canCreate: true, canCorrect: true });
  });

  it('sans le champ kind, l’enregistrement est un argent rapporté (compatibilité) ; kind invalide : 400', async () => {
    const { capitaine } = await realStaff();
    const joueur = await member(env, 'joueur', [C.MEMBRE]);
    const r = await json<{ contribution: { kind: string } }>(await post(capitaine.session, joueur.id, undefined, '50'));
    expect(r.contribution.kind).toBe('CONTRIBUTION');
    expect((await post(capitaine.session, joueur.id, 'DON' as never, '50')).status).toBe(400);
  });

  it('chaque transaction conserve joueur, type, montant, motif, date de la transaction, date d’enregistrement et responsable', async () => {
    const { officier } = await realStaff();
    const joueur = await member(env, 'joueur', [C.MEMBRE]);
    const when = daysAgo(3);
    const res = await json<{ contribution: { recordedAt: string } & Record<string, unknown> }>(
      await post(officier.session, joueur.id, 'EXPENSE', '750', { contributedAt: iso(when), comment: 'Équipement de raid' }),
    );
    expect(res.contribution).toMatchObject({
      kind: 'EXPENSE',
      amount: '750',
      comment: 'Équipement de raid',
      contributedAt: iso(when),
    });
    expect(res.contribution.recordedAt).toBeTruthy();
    expect(JSON.stringify(res.contribution)).toContain('officier');
  });

  it('même clé d’idempotence : rejouer la même requête ne double rien ; changer la catégorie avec la même clé : 409', async () => {
    const { capitaine } = await realStaff();
    const joueur = await member(env, 'joueur', [C.MEMBRE]);
    const key = newKey();
    const at = iso(daysAgo(1));
    expect((await post(capitaine.session, joueur.id, 'EXPENSE', '300', { idempotencyKey: key, contributedAt: at })).status).toBe(201);
    expect((await post(capitaine.session, joueur.id, 'EXPENSE', '300', { idempotencyKey: key, contributedAt: at })).status).toBe(200);
    expect((await post(capitaine.session, joueur.id, 'CONTRIBUTION', '300', { idempotencyKey: key, contributedAt: at })).status).toBe(409);
    expect(await env.deps.prisma.contribution.count()).toBe(1);
  });

  it('hiérarchie : pas pour soi-même, pas pour un rang égal ou supérieur ; l’Officier (plus haut) peut intervenir sur un Capitaine', async () => {
    const { capitaine, officier } = await realStaff();
    const autreCap = await member(env, 'capitaine2', [CAPITAINE_REEL]);
    for (const kind of ['CONTRIBUTION', 'EXPENSE'] as const) {
      expect((await post(capitaine.session, capitaine.id, kind, '10')).status).toBe(403); // soi-même
      expect((await post(capitaine.session, autreCap.id, kind, '10')).status).toBe(403); // rang égal
      expect((await post(capitaine.session, officier.id, kind, '10')).status).toBe(403); // rang supérieur
      expect((await post(officier.session, capitaine.id, kind, '10')).status).toBe(201); // un autre responsable habilité intervient
    }
  });

  it('un membre ordinaire (modèle Membre) ne peut jamais enregistrer, corriger ni annuler, même par requête directe à l’API', async () => {
    const { capitaine } = await realStaff();
    const ordinaire = await member(env, 'ordinaire', [C.MEMBRE]);
    const joueur = await member(env, 'joueur', [C.MEMBRE_PLUS]);
    const created = await json<{ contribution: { id: string } }>(await post(capitaine.session, joueur.id, 'EXPENSE', '100'));
    expect((await post(ordinaire.session, joueur.id, 'EXPENSE', '5')).status).toBe(403);
    expect((await post(ordinaire.session, joueur.id, 'CONTRIBUTION', '5')).status).toBe(403);
    expect((await post(ordinaire.session, ordinaire.id, 'CONTRIBUTION', '5')).status).toBe(403);
    expect(
      (await correct(ordinaire.session, created.contribution.id, { amount: '1', reason: 'je triche', expectedVersion: 1 })).status,
    ).toBe(403);
    expect((await cancel(ordinaire.session, created.contribution.id, { reason: 'je triche', expectedVersion: 1 })).status).toBe(403);
    expect((await applyRoles(ordinaire.session)).status).toBe(403);
    expect(await env.deps.prisma.contribution.count()).toBe(1);
    const row = await env.deps.prisma.contribution.findFirstOrThrow();
    expect(row.amount.toString()).toBe('100');
  });
});

describe('consultation en lecture seule pour les membres ordinaires', () => {
  it('un membre ordinaire voit les finances de tous (et les siennes) : indicateurs, historique, classement, tableau de bord', async () => {
    const { capitaine } = await realStaff();
    const a = await member(env, 'alpha', [C.MEMBRE]);
    const b = await member(env, 'bravo', [C.MEMBRE]);
    await post(capitaine.session, a.id, 'CONTRIBUTION', '900');
    await post(capitaine.session, a.id, 'EXPENSE', '300');
    for (const target of [a, b]) {
      const f = await json<Fiche>(await fiche(b.session, target.id));
      expect(f.capabilities).toMatchObject({ canCreate: false, canCorrect: false });
    }
    const fa = await json<Fiche>(await fiche(b.session, a.id));
    expect(fa.summary.finance).toMatchObject({ earned: '900', spent: '300', net: '600', ratio: '3.0000' });
    expect(fa.history.items.map((i) => i.kind).sort()).toEqual(['CONTRIBUTION', 'EXPENSE']);
    expect((await lb(b.session)).status).toBe(200);
    expect((await dash(b.session)).status).toBe(200);
  });

  it('filtre de l’historique par catégorie', async () => {
    const { capitaine } = await realStaff();
    const a = await member(env, 'alpha', [C.MEMBRE]);
    await post(capitaine.session, a.id, 'CONTRIBUTION', '900');
    await post(capitaine.session, a.id, 'EXPENSE', '300');
    const only = await json<Fiche>(await fiche(capitaine.session, a.id, '?kind=EXPENSE'));
    expect(only.history.items.map((i) => i.kind)).toEqual(['EXPENSE']);
    expect((await fiche(capitaine.session, a.id, '?kind=autre')).status).toBe(400);
  });

  it('sans aucune permission financière : 403 sur le classement et le tableau de bord ; 401 sans session', async () => {
    const nobody = await member(env, 'rien', [C.CREATE]);
    expect((await lb(null)).status).toBe(401);
    expect((await dash(null)).status).toBe(401);
    expect((await lb(nobody.session)).status).toBe(403);
    expect((await dash(nobody.session)).status).toBe(403);
  });
});

describe('classement de rentabilité', () => {
  async function scene() {
    const { capitaine } = await realStaff();
    const viewer = await member(env, 'lecteur', [C.MEMBRE]);
    const m = {
      alpha: await member(env, 'alpha', [C.MEMBRE]), // ratio 2, net 1000
      bravo: await member(env, 'bravo', [C.MEMBRE]), // ratio 2, net 2000
      charlie: await member(env, 'charlie', [C.MEMBRE]), // ratio infini (aucune dépense)
      delta: await member(env, 'delta', [C.MEMBRE]), // ratio 0 (déficit)
      echo: await member(env, 'echo', [C.MEMBRE]), // égalité : ratio 1
      zulu: await member(env, 'zulu', [C.MEMBRE]), // aucune transaction : non classé
    };
    const rec = (who: { id: string }, kind: 'CONTRIBUTION' | 'EXPENSE', amount: string, over: Record<string, unknown> = {}) =>
      post(capitaine.session, who.id, kind, amount, over);
    await rec(m.alpha, 'CONTRIBUTION', '2000');
    await rec(m.alpha, 'EXPENSE', '1000');
    await rec(m.bravo, 'CONTRIBUTION', '4000');
    await rec(m.bravo, 'EXPENSE', '2000');
    await rec(m.charlie, 'CONTRIBUTION', '500');
    await rec(m.delta, 'EXPENSE', '700');
    await rec(m.echo, 'CONTRIBUTION', '800');
    await rec(m.echo, 'EXPENSE', '800');
    return { capitaine, viewer, m };
  }

  it('tri par défaut : ratio décroissant puis bénéfice net ; infini en tête ; non classés séparés', async () => {
    const { viewer } = await scene();
    const b = await json<Lb>(await lb(viewer.session));
    expect(b.sort).toBe('ratio');
    expect(names(b)).toEqual(['1:charlie', '2:bravo', '3:alpha', '4:echo', '5:delta']);
    expect(b.entries[0]).toMatchObject({ ratioKind: 'infinite', ratio: null, status: 'profitable', spent: '0' });
    expect(b.entries[3]).toMatchObject({ ratio: '1.0000', status: 'balanced', net: '0' });
    expect(b.entries[4]).toMatchObject({ ratio: '0.0000', status: 'deficit', net: '-700' });
    expect(b.entries.some((e) => e.displayName === 'zulu')).toBe(false);
    // Non classés : tout membre présent sur le serveur sans transaction (personnel et lecteur compris), listés à part.
    expect(b.unclassified.total).toBe(5);
    expect(b.unclassified.entries.map((e) => e.displayName).sort()).toEqual(['capitaine', 'fondateur', 'lecteur', 'officier', 'zulu']);
    expect(b.total).toBe(5);
  });

  it('classements alternatifs : bénéfice net, argent rapporté, argent dépensé, nombre de contributions', async () => {
    const { viewer, capitaine, m } = await scene();
    await post(capitaine.session, m.alpha.id, 'CONTRIBUTION', '1'); // alpha : 2 contributions
    expect(names(await json<Lb>(await lb(viewer.session, '?sort=net'))).slice(0, 2)).toEqual(['1:bravo', '2:alpha']);
    expect(names(await json<Lb>(await lb(viewer.session, '?sort=earned'))).slice(0, 2)).toEqual(['1:bravo', '2:alpha']);
    expect(names(await json<Lb>(await lb(viewer.session, '?sort=spent'))).slice(0, 2)).toEqual(['1:bravo', '2:alpha']);
    expect((await json<Lb>(await lb(viewer.session, '?sort=count'))).entries[0]).toMatchObject({
      displayName: 'alpha',
      contributionCount: 2,
    });
  });

  it('la recherche garde le rang réel ; pagination ; paramètres invalides : 400', async () => {
    const { viewer } = await scene();
    const one = await json<Lb>(await lb(viewer.session, '?q=BRAV'));
    expect(names(one)).toEqual(['2:bravo']);
    const p2 = await json<Lb>(await lb(viewer.session, '?pageSize=2&page=2'));
    expect(names(p2)).toEqual(['3:alpha', '4:echo']);
    for (const qs of ['?sort=ordre', '?pageSize=101', '?pageSize=0', '?page=0', '?period=siecle', '?x=1']) {
      expect((await lb(viewer.session, qs)).status, qs).toBe(400);
    }
    expect((await lb(viewer.session, '?period=custom')).status).toBe(422);
    expect((await lb(viewer.session, '?period=custom&from=2026-02-30')).status).toBe(422);
  });

  it('périodes : le filtre s’applique à la fois aux contributions ET aux dépenses ; changer de période change les rangs', async () => {
    const { capitaine, viewer } = await scene();
    const p = await member(env, 'papa', [C.MEMBRE]);
    // Il y a 40 jours : gros apport ; aujourd'hui : grosse dépense -> déficit sur « aujourd'hui », excédent depuis toujours.
    await post(capitaine.session, p.id, 'CONTRIBUTION', '10000', { contributedAt: iso(daysAgo(40)) });
    // Instant courant (et non « il y a une minute ») : sinon le test échoue quand il s'exécute dans la minute qui suit minuit, heure de Paris.
    await post(capitaine.session, p.id, 'EXPENSE', '100', { contributedAt: iso(now()) });
    const all = await json<Lb>(await lb(viewer.session, '?period=all'));
    expect(all.entries.find((e) => e.displayName === 'papa')).toMatchObject({ earned: '10000', spent: '100' });
    const today = await json<Lb>(await lb(viewer.session, '?period=today'));
    expect(today.entries.find((e) => e.displayName === 'papa')).toMatchObject({ earned: '0', spent: '100', status: 'deficit' });
    const month = await json<Lb>(await lb(viewer.session, '?period=month'));
    const week = await json<Lb>(await lb(viewer.session, '?period=week'));
    expect(month.entries.some((e) => e.displayName === 'papa' && e.earned === '10000')).toBe(false);
    expect(week.entries.some((e) => e.displayName === 'papa' && e.spent === '100')).toBe(true);
    const custom = await json<Lb>(
      await lb(
        viewer.session,
        `?period=custom&from=${daysAgo(45).toISOString().slice(0, 10)}&to=${daysAgo(35).toISOString().slice(0, 10)}`,
      ),
    );
    expect(custom.entries.map((e) => e.displayName)).toEqual(['papa']);
    expect(custom.entries[0]).toMatchObject({ earned: '10000', spent: '0', ratioKind: 'infinite' });
    // Un joueur sans transaction DANS la période devient non classé pour cette période.
    expect(custom.unclassified.entries.some((e) => e.displayName === 'alpha')).toBe(true);
  });
});

describe('tableau de bord financier du clan', () => {
  it('totaux, ratio global, nombres de joueurs rentables/équilibrés/déficitaires, meilleurs contributeurs', async () => {
    const { capitaine } = await realStaff();
    const viewer = await member(env, 'lecteur', [C.MEMBRE]);
    const a = await member(env, 'alpha', [C.MEMBRE]);
    const b = await member(env, 'bravo', [C.MEMBRE]);
    const c = await member(env, 'charlie', [C.MEMBRE]);
    await member(env, 'delta', [C.MEMBRE]); // non classé
    await post(capitaine.session, a.id, 'CONTRIBUTION', '3000');
    await post(capitaine.session, a.id, 'EXPENSE', '1000');
    await post(capitaine.session, b.id, 'CONTRIBUTION', '500');
    await post(capitaine.session, b.id, 'EXPENSE', '500');
    await post(capitaine.session, c.id, 'EXPENSE', '200');
    const d = await json<{
      summary: Lb['summary'];
      topContributors: { displayName: string }[] | null;
      topProfitability: { displayName: string }[] | null;
    }>(await dash(viewer.session));
    expect(d.summary).toMatchObject({
      earned: '3500',
      spent: '1700',
      net: '1800',
      ratio: '2.0588',
      ratioKind: 'finite',
      profitable: 1,
      balanced: 1,
      deficit: 1,
      unclassified: 5, // fondateur, capitaine, officier, lecteur et delta : aucune transaction
      contributionCount: 2,
      expenseCount: 3,
    });
    expect(d.topContributors!.map((e) => e.displayName)).toEqual(['alpha', 'bravo']);
    expect(d.topProfitability![0]!.displayName).toBe('alpha');
    // Le bilan n’est jamais présenté comme la caisse réelle : la clé ne s’appelle pas « treasury/solde/caisse ».
    expect(JSON.stringify(d)).not.toMatch(/tresor|treasury|caisse|solde/i);
  });

  it('ratio global : infini sans dépense, non classé sans transaction', async () => {
    const { capitaine } = await realStaff();
    const viewer = await member(env, 'lecteur', [C.MEMBRE]);
    const a = await member(env, 'alpha', [C.MEMBRE]);
    const empty = await json<{ summary: Lb['summary'] }>(await dash(viewer.session));
    expect(empty.summary).toMatchObject({ ratioKind: 'unclassified', ratio: null, net: '0' });
    await post(capitaine.session, a.id, 'CONTRIBUTION', '10');
    const inf = await json<{ summary: Lb['summary'] }>(await dash(viewer.session));
    expect(inf.summary).toMatchObject({ ratioKind: 'infinite', ratio: null });
  });

  it('sans contributions.leaderboard.view : totaux seulement, classements absents', async () => {
    const { capitaine } = await realStaff();
    const a = await member(env, 'alpha', [C.MEMBRE]);
    await post(capitaine.session, a.id, 'CONTRIBUTION', '10');
    const onlyView = await member(env, 'vue', [C.VIEW]);
    const d = await json<{ summary: Lb['summary']; topContributors: unknown; topProfitability: unknown }>(await dash(onlyView.session));
    expect(d.summary.earned).toBe('10');
    expect(d.topContributors).toBeNull();
    expect(d.topProfitability).toBeNull();
    expect((await lb(onlyView.session)).status).toBe(403);
  });
});

describe('corrections et annulations : jamais comptées deux fois', () => {
  it('corriger une dépense remplace son montant dans les totaux (une seule fois) ; l’original reste dans l’historique', async () => {
    const { capitaine, officier } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    await post(capitaine.session, j.id, 'CONTRIBUTION', '1000');
    const e = await json<{ contribution: { id: string } }>(await post(capitaine.session, j.id, 'EXPENSE', '400'));
    expect(
      (await correct(officier.session, e.contribution.id, { amount: '250', reason: 'erreur de saisie', expectedVersion: 1 })).status,
    ).toBe(200);
    const f = await json<Fiche>(await fiche(officier.session, j.id));
    expect(f.summary.finance).toMatchObject({ earned: '1000', spent: '250', net: '750', ratio: '4.0000', expenseCount: 1 });
    const rows = await env.deps.prisma.contributionRevision.findMany({ where: { contributionId: e.contribution.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.previousAmount.toString()).toBe('400');
  });

  it('annuler une contribution la retire des totaux (une seule fois), la ligne reste ; rejouer l’annulation est refusé', async () => {
    const { capitaine, officier } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    const c1 = await json<{ contribution: { id: string } }>(await post(capitaine.session, j.id, 'CONTRIBUTION', '600'));
    await post(capitaine.session, j.id, 'CONTRIBUTION', '400');
    await post(capitaine.session, j.id, 'EXPENSE', '500');
    expect((await cancel(officier.session, c1.contribution.id, { reason: 'doublon', expectedVersion: 1 })).status).toBe(200);
    const again = await cancel(officier.session, c1.contribution.id, { reason: 'doublon', expectedVersion: 2 });
    expect([409, 422]).toContain(again.status);
    const f = await json<Fiche>(await fiche(officier.session, j.id));
    expect(f.summary.finance).toMatchObject({ earned: '400', spent: '500', net: '-100', contributionCount: 1, status: 'deficit' });
    expect(await env.deps.prisma.contribution.count()).toBe(3);
    const board = await json<Lb>(await lb(officier.session));
    expect(board.summary).toMatchObject({ earned: '400', spent: '500', net: '-100' });
  });

  it('correction et annulation concurrentes de la même dépense : une seule l’emporte, le total reste exact', async () => {
    const { capitaine, officier } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    const e = await json<{ contribution: { id: string } }>(await post(capitaine.session, j.id, 'EXPENSE', '400'));
    const [r1, r2] = await Promise.all([
      correct(officier.session, e.contribution.id, { amount: '100', reason: 'correction simultanée', expectedVersion: 1 }),
      cancel(officier.session, e.contribution.id, { reason: 'annulation simultanée', expectedVersion: 1 }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    const f = await json<Fiche>(await fiche(officier.session, j.id));
    expect(['100', '0']).toContain(f.summary.finance.spent);
    expect(await env.deps.prisma.contributionRevision.count({ where: { contributionId: e.contribution.id } })).toBe(1);
  });

  it('le motif est obligatoire pour toute correction ou annulation', async () => {
    const { capitaine, officier } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    const e = await json<{ contribution: { id: string } }>(await post(capitaine.session, j.id, 'EXPENSE', '400'));
    expect((await correct(officier.session, e.contribution.id, { amount: '1', expectedVersion: 1 })).status).toBe(400);
    expect((await cancel(officier.session, e.contribution.id, { reason: 'x', expectedVersion: 1 })).status).toBeGreaterThanOrEqual(400);
  });

  it('on ne peut pas corriger ses propres transactions ; un autre responsable habilité de rang supérieur le peut', async () => {
    const { capitaine, officier } = await realStaff();
    const e = await json<{ contribution: { id: string } }>(await post(officier.session, capitaine.id, 'EXPENSE', '300'));
    expect(
      (await correct(capitaine.session, e.contribution.id, { amount: '1', reason: 'je me corrige moi-même', expectedVersion: 1 })).status,
    ).toBe(403);
    expect(
      (await correct(officier.session, e.contribution.id, { amount: '200', reason: 'ajustement validé', expectedVersion: 1 })).status,
    ).toBe(200);
  });
});

describe('révocation des rôles', () => {
  it('Officier retiré sur Discord : l’écriture est refusée dès la requête suivante, la lecture demeure selon les droits restants', async () => {
    const { officier } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    expect((await post(officier.session, j.id, 'EXPENSE', '10')).status).toBe(201);
    env.fake.members.get(officier.id)!.roles = [];
    env.advance(11_000); // la fraîcheur d'une mutation sensible est de 10 s
    expect((await post(officier.session, j.id, 'EXPENSE', '10')).status).toBe(403);
    expect((await post(officier.session, j.id, 'CONTRIBUTION', '10')).status).toBe(403);
    expect(await env.deps.prisma.contribution.count()).toBe(1);
  });

  it('Capitaine rétrogradé en membre ordinaire : plus d’écriture, mais lecture seule (modèle Membre)', async () => {
    const { capitaine } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    expect((await post(capitaine.session, j.id, 'CONTRIBUTION', '10')).status).toBe(201);
    env.fake.members.get(capitaine.id)!.roles = [C.MEMBRE];
    env.advance(11_000);
    expect((await post(capitaine.session, j.id, 'CONTRIBUTION', '10')).status).toBe(403);
    expect((await fiche(capitaine.session, j.id)).status).toBe(200);
    expect((await lb(capitaine.session)).status).toBe(200);
  });

  it('Discord injoignable pendant une écriture financière : 503 (jamais d’écriture sur des droits non vérifiés)', async () => {
    const { capitaine } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    env.fake.down = true;
    env.advance(11_000);
    const res = await post(capitaine.session, j.id, 'EXPENSE', '10');
    env.fake.down = false;
    expect(res.status).toBe(503);
    expect(await env.deps.prisma.contribution.count()).toBe(0);
  });
});
