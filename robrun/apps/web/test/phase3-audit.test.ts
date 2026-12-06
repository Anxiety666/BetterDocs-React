import { beforeEach, describe, expect, it } from 'vitest';
import { FINANCE_ROLES } from '@robrun/core';
import {
  handleCancelContribution,
  handleCorrectContribution,
  handleMemberContributions,
  handleRecordContribution,
} from '@/server/handlers/contributions';
import { handleApplyFinanceRoles, handleClanFinance, handleFinanceLeaderboard, handleGetFinanceRoles } from '@/server/handlers/finance';
import { C, call, iso, json, member, newKey, request, setupPhase3, type Env, type LoginResult } from './phase3-helpers';

/**
 * AUDIT FINAL de la phase 3 — tests ajoutés pour la recherche active de failles (aucun test existant modifié ni retiré).
 * Tout est exécuté contre un FAUX Discord en mémoire et un vrai PostgreSQL : aucune de ces vérifications n'a été faite
 * avec un véritable serveur Discord.
 */
const CAPITAINE_REEL = FINANCE_ROLES[0].id;
const OFFICIER_REEL = FINANCE_ROLES[1].id;

let env: Env;
beforeEach(async () => {
  env = await setupPhase3();
  writes.clear();
});

const now = () => env.deps.now();
const daysAgo = (n: number) => new Date(now().getTime() - n * 86_400_000);
const userId = async (discordId: string) => (await env.deps.prisma.user.findUniqueOrThrow({ where: { discordId } })).id;

async function realStaff() {
  env.fake.addRole(CAPITAINE_REEL, 'Capitaine', 30);
  env.fake.addRole(OFFICIER_REEL, 'Officier', 35);
  const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
  const res = await handleApplyFinanceRoles(
    env.deps,
    request('/api/admin/finance-roles', { method: 'POST', ...call(fondateur.session), body: {} }),
  );
  expect(res.status).toBe(200);
  const capitaine = await member(env, 'capitaine', [CAPITAINE_REEL]);
  const officier = await member(env, 'officier', [OFFICIER_REEL]);
  return { fondateur, capitaine, officier };
}

type Kind = 'CONTRIBUTION' | 'EXPENSE';
/** Limite d'écriture : 30 par minute et par utilisateur. Les tests qui en font davantage avancent l'horloge (un test dédié vérifie le 429). */
const writes = new Map<string, number>();
function unthrottle(s: LoginResult | null) {
  if (!s?.cookie) return;
  const n = (writes.get(s.cookie) ?? 0) + 1;
  if (n >= 20) {
    env.advance(125_000);
    writes.clear();
  } else writes.set(s.cookie, n);
}
async function post(
  s: LoginResult | null,
  discordId: string,
  kind: Kind | undefined,
  amount: unknown,
  over: Record<string, unknown> = {},
  extra: Parameters<typeof request>[1] = {},
) {
  const id = await userId(discordId);
  unthrottle(s);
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
const correct = (s: LoginResult | null, id: string, body: Record<string, unknown>, extra: Parameters<typeof request>[1] = {}) =>
  handleCorrectContribution(env.deps, request(`/api/contributions/${id}`, { method: 'PATCH', ...(s ? call(s) : {}), body, ...extra }), id);
const cancel = (s: LoginResult | null, id: string, body: Record<string, unknown>, extra: Parameters<typeof request>[1] = {}) =>
  handleCancelContribution(
    env.deps,
    request(`/api/contributions/${id}/cancel`, { method: 'POST', ...(s ? call(s) : {}), body, ...extra }),
    id,
  );
const lb = (s: LoginResult | null, qs = '') =>
  handleFinanceLeaderboard(env.deps, request(`/api/finance/leaderboard${qs}`, s ? call(s) : {}));
const dash = (s: LoginResult | null, qs = '') => handleClanFinance(env.deps, request(`/api/finance/dashboard${qs}`, s ? call(s) : {}));

interface Fiche {
  summary: { finance: { earned: string; spent: string; net: string; ratioKind: string; ratio: string | null; status: string } };
  history: { items: { id: string; kind: string; amount: string; status: string }[]; total: number };
  capabilities: { canCreate: boolean; canCorrect: boolean };
}
interface Lb {
  entries: {
    rank: number;
    displayName: string;
    earned: string;
    spent: string;
    net: string;
    ratio: string | null;
    ratioKind: string;
    status: string;
  }[];
  total: number;
  unclassified: { total: number };
  summary: { earned: string; spent: string; net: string; ratioKind: string; ratio: string | null };
}

// ------------------------------------------------------------------------------------------ 1. contournement de l'API

describe('audit — tentatives directes sur l’API (aucun contournement par le front)', () => {
  it('chaque écriture financière exige session, jeton CSRF, origine et permission : 401 / 403, et AUCUNE ligne créée', async () => {
    const { capitaine } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    const base = await json<{ contribution: { id: string } }>(await post(capitaine.session, j.id, 'EXPENSE', '300'));
    const cid = base.contribution.id;
    const before = await env.deps.prisma.contribution.count();

    const ordinary = await member(env, 'ordinaire', [C.MEMBRE]);
    const attempts: [string, () => Promise<Response>, number][] = [
      ['sans session (dépense)', () => post(null, j.id, 'EXPENSE', '5'), 401],
      ['sans session (rapporté)', () => post(null, j.id, 'CONTRIBUTION', '5'), 401],
      ['sans session (correction)', () => correct(null, cid, { amount: '1', reason: 'falsification', expectedVersion: 1 }), 401],
      ['sans session (annulation)', () => cancel(null, cid, { reason: 'falsification', expectedVersion: 1 }), 401],
      ['CSRF faux (dépense)', () => post(capitaine.session, j.id, 'EXPENSE', '5', {}, { csrf: 'faux' }), 403],
      [
        'origine étrangère (rapporté)',
        () => post(capitaine.session, j.id, 'CONTRIBUTION', '5', {}, { origin: 'https://evil.example' }),
        403,
      ],
      ['sans origine (dépense)', () => post(capitaine.session, j.id, 'EXPENSE', '5', {}, { origin: null }), 403],
      [
        'CSRF faux (correction)',
        () => correct(capitaine.session, cid, { amount: '1', reason: 'falsification', expectedVersion: 1 }, { csrf: 'faux' }),
        403,
      ],
      [
        'origine étrangère (annulation)',
        () => cancel(capitaine.session, cid, { reason: 'falsification', expectedVersion: 1 }, { origin: 'https://evil.example' }),
        403,
      ],
      ['membre ordinaire (dépense)', () => post(ordinary.session, j.id, 'EXPENSE', '5'), 403],
      ['membre ordinaire (rapporté)', () => post(ordinary.session, j.id, 'CONTRIBUTION', '5'), 403],
      [
        'membre ordinaire (correction)',
        () => correct(ordinary.session, cid, { amount: '1', reason: 'falsification', expectedVersion: 1 }),
        403,
      ],
      ['membre ordinaire (annulation)', () => cancel(ordinary.session, cid, { reason: 'falsification', expectedVersion: 1 }), 403],
    ];
    for (const [label, run, expected] of attempts) expect({ label, status: (await run()).status }).toEqual({ label, status: expected });
    expect(await env.deps.prisma.contribution.count()).toBe(before);
    const row = await env.deps.prisma.contribution.findUniqueOrThrow({ where: { id: cid } });
    expect(row.amount.toFixed(0)).toBe('300');
    expect(row.version).toBe(1);
    expect(await env.deps.prisma.contributionRevision.count()).toBe(0);
  });

  it('les rôles Capitaine/Officier réels ne donnent AUCUN accès aux routes d’administration des permissions (403)', async () => {
    const { capitaine, officier } = await realStaff();
    for (const s of [capitaine.session, officier.session]) {
      expect((await handleGetFinanceRoles(env.deps, request('/api/admin/finance-roles', call(s)))).status).toBe(403);
      expect(
        (await handleApplyFinanceRoles(env.deps, request('/api/admin/finance-roles', { method: 'POST', ...call(s), body: {} }))).status,
      ).toBe(403);
    }
  });

  it('un champ « kind », « status », « amount » ou tout champ inconnu dans une correction/annulation est refusé (400) : la catégorie est immuable', async () => {
    const { capitaine, officier } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    const tx = await json<{ contribution: { id: string } }>(await post(capitaine.session, j.id, 'EXPENSE', '300'));
    const id = tx.contribution.id;
    for (const extra of [
      { kind: 'CONTRIBUTION' },
      { status: 'ACTIVE' },
      { memberDiscordId: '1' },
      { originalAmount: '1' },
      { version: 9 },
      { recordedBy: 'x' },
    ]) {
      const c = await correct(officier.session, id, { amount: '1', reason: 'falsification', expectedVersion: 1, ...extra });
      expect({ extra, status: c.status }).toEqual({ extra, status: 400 });
      const a = await cancel(officier.session, id, { reason: 'falsification', expectedVersion: 1, ...extra });
      expect({ extra, status: a.status }).toEqual({ extra, status: 400 });
    }
    const row = await env.deps.prisma.contribution.findUniqueOrThrow({ where: { id } });
    expect(row.kind).toBe('EXPENSE');
    expect(row.amount.toFixed(0)).toBe('300');
    expect(row.version).toBe(1);
  });

  it('la base elle-même refuse de changer la catégorie, le joueur, le montant d’origine ou de supprimer (même en SQL direct)', async () => {
    const { capitaine } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    const tx = await json<{ contribution: { id: string } }>(await post(capitaine.session, j.id, 'EXPENSE', '300'));
    const id = tx.contribution.id;
    const p = env.deps.prisma;
    await expect(p.$executeRawUnsafe(`UPDATE "Contribution" SET "kind"='CONTRIBUTION' WHERE "id"=$1`, id)).rejects.toThrow();
    await expect(p.$executeRawUnsafe(`UPDATE "Contribution" SET "originalAmount"=1 WHERE "id"=$1`, id)).rejects.toThrow();
    await expect(p.$executeRawUnsafe(`UPDATE "Contribution" SET "memberDiscordId"='1' WHERE "id"=$1`, id)).rejects.toThrow();
    await expect(p.$executeRawUnsafe(`DELETE FROM "Contribution" WHERE "id"=$1`, id)).rejects.toThrow();
    const row = await p.contribution.findUniqueOrThrow({ where: { id } });
    expect(row.kind).toBe('EXPENSE');
    expect(row.amount.toFixed(0)).toBe('300');
  });

  it('montants falsifiés (dépense et rapporté) : formats ambigus, signes, exposants, nombres JSON, valeurs hors bornes → refusés, rien d’écrit', async () => {
    const { capitaine } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    const bad: unknown[] = [
      '',
      ' ',
      '0',
      '-5',
      '+5',
      '1.5',
      '1,5',
      '1e3',
      '0x10',
      '１２３', // chiffres pleine chasse
      '١٢٣', // chiffres arabes
      'NaN',
      'Infinity',
      '9'.repeat(20),
      '1000000000000001',
      1000,
      1e21,
      null,
      undefined,
      true,
      { $gt: 0 },
      ['5'],
    ];
    for (const kind of ['EXPENSE', 'CONTRIBUTION'] as const) {
      for (const amount of bad) {
        const r = await post(capitaine.session, j.id, kind, amount);
        expect({ kind, amount, ok: r.status === 400 || r.status === 422 }).toEqual({ kind, amount, ok: true });
      }
    }
    expect(await env.deps.prisma.contribution.count()).toBe(0);
    // bornes acceptées : 1 et 10^15
    expect((await post(capitaine.session, j.id, 'EXPENSE', '1')).status).toBe(201);
    expect((await post(capitaine.session, j.id, 'EXPENSE', '1000000000000000')).status).toBe(201);
    expect((await post(capitaine.session, j.id, 'EXPENSE', '1 000')).status).toBe(201); // groupement par espaces toléré, stocké « 1000 »
    const amounts = (await env.deps.prisma.contribution.findMany({ orderBy: { recordedAt: 'asc' } })).map((c) => c.amount.toFixed(0));
    expect(amounts).toEqual(['1', '1000000000000000', '1000']);
  });

  it('dates : futur refusé pour les deux catégories (message neutre), date trop ancienne refusée, date invalide refusée', async () => {
    const { capitaine } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    for (const kind of ['EXPENSE', 'CONTRIBUTION'] as const) {
      const future = await post(capitaine.session, j.id, kind, '10', { contributedAt: iso(new Date(now().getTime() + 3_600_000)) });
      expect(future.status).toBe(422);
      const body = await json<{ champs?: Record<string, string>; message?: string }>(future);
      expect(JSON.stringify(body)).toMatch(/transaction/);
      expect(JSON.stringify(body)).not.toMatch(/du don/);
      expect((await post(capitaine.session, j.id, kind, '10', { contributedAt: '1999-12-31T00:00:00.000Z' })).status).toBe(422);
      expect((await post(capitaine.session, j.id, kind, '10', { contributedAt: 'pas-une-date' })).status).toBeGreaterThanOrEqual(400);
    }
    expect(await env.deps.prisma.contribution.count()).toBe(0);
  });

  it('manipulation du classement par la requête : tri/paramètres inconnus ou hostiles → 400, jamais d’erreur 500, rang inchangé par la recherche', async () => {
    const { capitaine } = await realStaff();
    const a = await member(env, 'alpha', [C.MEMBRE]);
    const b = await member(env, 'bravo', [C.MEMBRE]);
    await post(capitaine.session, a.id, 'CONTRIBUTION', '1000');
    await post(capitaine.session, b.id, 'CONTRIBUTION', '3000');
    const v = await member(env, 'lecteur', [C.MEMBRE]);
    const hostile = [
      '?sort=ratio;DROP TABLE "Contribution"',
      '?sort=earned%20desc',
      '?period=forever',
      '?period=custom&from=2026-02-30&to=2026-03-01',
      '?period=custom&from=2026-05-02&to=2026-05-01',
      '?period=custom',
      '?page=0',
      '?page=-1',
      '?pageSize=100000',
      '?page=abc',
    ];
    for (const qs of hostile) {
      const r = await lb(v.session, qs);
      expect({ qs, ok: r.status === 400 || r.status === 422 }).toEqual({ qs, ok: true });
    }
    // Recherche « injection » : traitée comme du texte, aucun résultat, aucune erreur.
    const inj = await lb(v.session, `?q=${encodeURIComponent(`'; DROP TABLE "Contribution"; --`)}`);
    expect(inj.status).toBe(200);
    expect((await json<Lb>(inj)).entries).toEqual([]);
    expect(await env.deps.prisma.contribution.count()).toBe(2);
    // La recherche ne change pas le rang réel.
    const searched = await json<Lb>(await lb(v.session, '?q=alpha'));
    expect(searched.entries.map((e) => `${e.rank}:${e.displayName}`)).toEqual(['2:alpha']);
  });
});

describe('audit — limitation de débit des écritures financières', () => {
  it('au-delà de 30 écritures par minute pour un même utilisateur : 429, et seules les 30 premières lignes existent', async () => {
    const { capitaine } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    const id = await userId(j.id);
    const statuses: number[] = [];
    for (let i = 0; i < 34; i++) {
      const r = await handleRecordContribution(
        env.deps,
        request(`/api/contributions/members/${id}`, {
          method: 'POST',
          ...call(capitaine.session),
          body: { kind: 'EXPENSE', amount: '1', contributedAt: iso(daysAgo(1)), idempotencyKey: newKey() },
        }),
        id,
      );
      statuses.push(r.status);
    }
    expect(statuses.filter((s) => s === 201).length).toBe(30);
    expect(statuses.filter((s) => s === 429).length).toBe(4);
    expect(await env.deps.prisma.contribution.count()).toBe(30);
  });
});

// --------------------------------------------------------------------------------- 2. cohérence front / back (capacités)

describe('audit — l’indication d’interface (capabilities) coïncide avec la décision réelle du serveur', () => {
  it('pour chaque acteur × chaque cible : canCreate (affichage) == résultat réel de l’écriture (201 / 403), canCorrect == correction réelle', async () => {
    const { capitaine, officier, fondateur } = await realStaff();
    const bis = await member(env, 'bis', [C.CAPITAINE_BIS]);
    const membre = await member(env, 'membre', [C.MEMBRE]);
    const membre2 = await member(env, 'membre2', [C.MEMBRE]);
    const actors = { capitaine, officier, fondateur, bis, membre };
    const targets = { capitaine, officier, fondateur, bis, membre2 };
    let checked = 0;
    for (const [an, actor] of Object.entries(actors)) {
      for (const [tn, target] of Object.entries(targets)) {
        const view = await json<Fiche>(await fiche(actor.session, target.id));
        const res = await post(actor.session, target.id, 'EXPENSE', '7');
        const wrote = res.status === 201;
        expect({ an, tn, canCreate: view.capabilities.canCreate, wrote }).toEqual({ an, tn, canCreate: wrote, wrote });
        if (!wrote) expect([403]).toContain(res.status);
        if (wrote) {
          const created = await json<{ contribution: { id: string } }>(res);
          const fresh = await json<Fiche>(await fiche(actor.session, target.id));
          const c = await correct(actor.session, created.contribution.id, {
            amount: '8',
            reason: 'vérification cohérence',
            expectedVersion: 1,
          });
          expect({ an, tn, canCorrect: fresh.capabilities.canCorrect, corrected: c.status === 200 }).toEqual({
            an,
            tn,
            canCorrect: c.status === 200,
            corrected: c.status === 200,
          });
        }
        checked++;
      }
    }
    expect(checked).toBe(25);
    // Les membres ordinaires n'écrivent nulle part ; les rangs égaux ne s'écrivent pas entre eux.
    const rows = await env.deps.prisma.contribution.findMany({ where: { recordedByDiscordId: membre.id } });
    expect(rows).toEqual([]);
  });
});

describe('audit — distinction « sur soi-même » / « hiérarchie » (messages et journal)', () => {
  it('une écriture sur soi-même est journalisée « self_blocked », sur un pair ou un supérieur « hierarchy_blocked » ; aucune transaction créée', async () => {
    const { capitaine, officier } = await realStaff();
    const bis = await member(env, 'bis', [C.CAPITAINE_BIS]);
    const count = (action: string) => env.deps.prisma.auditLog.count({ where: { action } });
    expect((await post(capitaine.session, capitaine.id, 'EXPENSE', '10')).status).toBe(403);
    expect(await count('contribution.self_blocked')).toBe(1);
    expect(await count('contribution.hierarchy_blocked')).toBe(0);
    expect((await post(capitaine.session, bis.id, 'EXPENSE', '10')).status).toBe(403); // pair (même position 30)
    expect((await post(capitaine.session, officier.id, 'CONTRIBUTION', '10')).status).toBe(403); // supérieur
    expect(await count('contribution.hierarchy_blocked')).toBe(2);
    expect(await count('contribution.self_blocked')).toBe(1);
    expect(await env.deps.prisma.contribution.count()).toBe(0);
  });
});

// ------------------------------------------------------------------------------ 3. perte de permission en session active

describe('audit — perte de permission pendant une session active', () => {
  it('lecture : retirer le rôle sur Discord coupe fiche, classement et tableau de bord au plus tard après 10 s (donnée sensible)', async () => {
    const { capitaine } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    await post(capitaine.session, j.id, 'CONTRIBUTION', '10');
    const lecteur = await member(env, 'lecteur', [C.MEMBRE]);
    expect((await fiche(lecteur.session, j.id)).status).toBe(200);
    expect((await lb(lecteur.session)).status).toBe(200);
    expect((await dash(lecteur.session)).status).toBe(200);
    env.fake.members.get(lecteur.id)!.roles = [];
    env.advance(11_000);
    expect((await fiche(lecteur.session, j.id)).status).toBe(403);
    expect((await lb(lecteur.session)).status).toBe(403);
    expect((await dash(lecteur.session)).status).toBe(403);
  });

  it('retrait d’une permission d’un rôle dans la base : effet immédiat (aucune permission figée dans la session)', async () => {
    const { capitaine } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    expect((await post(capitaine.session, j.id, 'EXPENSE', '10')).status).toBe(201);
    await env.deps.prisma.rolePermission.deleteMany({ where: { roleId: CAPITAINE_REEL, permission: 'contributions.create' } });
    expect((await post(capitaine.session, j.id, 'EXPENSE', '10')).status).toBe(403);
    expect((await post(capitaine.session, j.id, 'CONTRIBUTION', '10')).status).toBe(403);
    expect((await fiche(capitaine.session, j.id)).status).toBe(200); // lecture conservée
    expect(await env.deps.prisma.contribution.count()).toBe(1);
  });

  it('le membre perdant « correct » ne peut plus corriger ni annuler, même avec une version valide', async () => {
    const { capitaine, officier } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    const tx = await json<{ contribution: { id: string } }>(await post(capitaine.session, j.id, 'EXPENSE', '300'));
    await env.deps.prisma.rolePermission.deleteMany({ where: { roleId: OFFICIER_REEL, permission: 'contributions.correct' } });
    expect(
      (await correct(officier.session, tx.contribution.id, { amount: '1', reason: 'permission retirée', expectedVersion: 1 })).status,
    ).toBe(403);
    expect((await cancel(officier.session, tx.contribution.id, { reason: 'permission retirée', expectedVersion: 1 })).status).toBe(403);
    const row = await env.deps.prisma.contribution.findUniqueOrThrow({ where: { id: tx.contribution.id } });
    expect(row.amount.toFixed(0)).toBe('300');
  });

  it('promotion/rétrogradation sur Discord pendant la session : la hiérarchie est relue en direct à chaque écriture', async () => {
    const { capitaine, officier } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    // L'Officier est promu au rang du Fondateur (40) : il dépasse désormais le Capitaine… il l'était déjà (35 > 30).
    // Ici, le CAPITAINE devient plus haut gradé que l'officier : il peut alors intervenir sur lui.
    expect((await post(capitaine.session, officier.id, 'EXPENSE', '5')).status).toBe(403);
    env.fake.roles.get(CAPITAINE_REEL)!.position = 36;
    // Le cache des positions du faux serveur est relu à chaque écriture sensible.
    env.advance(11_000);
    expect((await post(capitaine.session, officier.id, 'EXPENSE', '5')).status).toBe(201);
    env.fake.roles.get(CAPITAINE_REEL)!.position = 30;
    env.advance(11_000);
    expect((await post(capitaine.session, officier.id, 'EXPENSE', '5')).status).toBe(403);
    expect((await post(capitaine.session, j.id, 'EXPENSE', '5')).status).toBe(201);
  });
});

// ---------------------------------------------------------------- 4. scénarios d'intégrité financière (recomputation)

describe('audit — scénarios financiers et cohérence avec les transactions enregistrées', () => {
  /** Recalcul INDÉPENDANT (BigInt) à partir des lignes brutes de la base : sert d'oracle au classement et aux fiches. */
  async function oracle() {
    const rows = await env.deps.prisma.contribution.findMany({ where: { status: 'ACTIVE' } });
    const by = new Map<string, { earned: bigint; spent: bigint }>();
    for (const r of rows) {
      const e = by.get(r.memberDiscordId) ?? { earned: 0n, spent: 0n };
      const v = BigInt(r.amount.toFixed(0));
      if (r.kind === 'CONTRIBUTION') e.earned += v;
      else e.spent += v;
      by.set(r.memberDiscordId, e);
    }
    return by;
  }

  it('joueur rentable / déficitaire / équilibré / sans transaction / rapporté sans dépense / dépensé sans rapport : statuts et ratios exacts', async () => {
    const { capitaine } = await realStaff();
    const m = {
      rentable: await member(env, 'rentable', [C.MEMBRE]),
      deficit: await member(env, 'deficit', [C.MEMBRE]),
      equilibre: await member(env, 'equilibre', [C.MEMBRE]),
      vide: await member(env, 'vide', [C.MEMBRE]),
      sansdepense: await member(env, 'sansdepense', [C.MEMBRE]),
      sansapport: await member(env, 'sansapport', [C.MEMBRE]),
    };
    await post(capitaine.session, m.rentable.id, 'CONTRIBUTION', '3000');
    await post(capitaine.session, m.rentable.id, 'EXPENSE', '1000');
    await post(capitaine.session, m.deficit.id, 'CONTRIBUTION', '100');
    await post(capitaine.session, m.deficit.id, 'EXPENSE', '400');
    await post(capitaine.session, m.equilibre.id, 'CONTRIBUTION', '250');
    await post(capitaine.session, m.equilibre.id, 'EXPENSE', '250');
    await post(capitaine.session, m.sansdepense.id, 'CONTRIBUTION', '42');
    await post(capitaine.session, m.sansapport.id, 'EXPENSE', '9');

    const expected: Record<string, { net: string; ratioKind: string; ratio: string | null; status: string }> = {
      rentable: { net: '2000', ratioKind: 'finite', ratio: '3.0000', status: 'profitable' },
      deficit: { net: '-300', ratioKind: 'finite', ratio: '0.2500', status: 'deficit' },
      equilibre: { net: '0', ratioKind: 'finite', ratio: '1.0000', status: 'balanced' },
      sansdepense: { net: '42', ratioKind: 'infinite', ratio: null, status: 'profitable' },
      sansapport: { net: '-9', ratioKind: 'finite', ratio: '0.0000', status: 'deficit' },
      vide: { net: '0', ratioKind: 'unclassified', ratio: null, status: 'unclassified' },
    };
    for (const [name, exp] of Object.entries(expected)) {
      const f = await json<Fiche>(await fiche(capitaine.session, m[name as keyof typeof m].id));
      expect({ name, ...pick(f.summary.finance) }).toEqual({ name, ...exp });
    }
    const board = await json<Lb>(await lb(capitaine.session));
    expect(board.entries.map((e) => e.displayName)).not.toContain('vide');
    expect(board.unclassified.total).toBeGreaterThanOrEqual(1);
  });

  function pick(f: { net: string; ratioKind: string; ratio: string | null; status: string }) {
    return { net: f.net, ratioKind: f.ratioKind, ratio: f.ratio, status: f.status };
  }

  it('montants très élevés : sommes exactes au-delà de 2^53 (plusieurs transactions de 10^15), net négatif, ratio exact', async () => {
    const { capitaine } = await realStaff();
    const j = await member(env, 'riche', [C.MEMBRE]);
    const big = '1000000000000000';
    for (let i = 0; i < 7; i++) await post(capitaine.session, j.id, 'CONTRIBUTION', big);
    for (let i = 0; i < 12; i++) await post(capitaine.session, j.id, 'EXPENSE', big);
    await post(capitaine.session, j.id, 'EXPENSE', '1');
    const f = await json<Fiche>(await fiche(capitaine.session, j.id));
    expect(f.summary.finance.earned).toBe('7000000000000000');
    expect(f.summary.finance.spent).toBe('12000000000000001');
    expect(f.summary.finance.net).toBe('-5000000000000001');
    // 7e15 / 12000000000000001 = 0.58333333333333…  (4 décimales, arrondi demi-supérieur)
    expect(f.summary.finance.ratio).toBe('0.5833');
    expect(f.summary.finance.status).toBe('deficit');
    const board = await json<Lb>(await lb(capitaine.session));
    expect(board.summary.net).toBe('-5000000000000001');
    expect(Number.isSafeInteger(Number('12000000000000001'))).toBe(false); // preuve que le flottant serait faux ici
  });

  it('correction et annulation : le total affiché == somme des transactions ACTIVES enregistrées (rien compté deux fois), original conservé', async () => {
    const { capitaine, officier } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    const a = await json<{ contribution: { id: string } }>(await post(capitaine.session, j.id, 'CONTRIBUTION', '1000'));
    const b = await json<{ contribution: { id: string } }>(await post(capitaine.session, j.id, 'EXPENSE', '600'));
    const c = await json<{ contribution: { id: string } }>(await post(capitaine.session, j.id, 'EXPENSE', '50'));
    expect(
      (await correct(officier.session, b.contribution.id, { amount: '400', reason: 'erreur de saisie', expectedVersion: 1 })).status,
    ).toBe(200);
    // Rejouer la même correction (même version périmée) : refus, pas de double application.
    expect(
      (await correct(officier.session, b.contribution.id, { amount: '400', reason: 'erreur de saisie', expectedVersion: 1 })).status,
    ).toBe(409);
    expect((await cancel(officier.session, c.contribution.id, { reason: 'saisie en double', expectedVersion: 1 })).status).toBe(200);
    expect(
      (await cancel(officier.session, c.contribution.id, { reason: 'saisie en double', expectedVersion: 2 })).status,
    ).toBeGreaterThanOrEqual(400);
    expect(
      (await correct(officier.session, a.contribution.id, { amount: '1200', reason: 'complément constaté', expectedVersion: 1 })).status,
    ).toBe(200);
    const f = await json<Fiche>(await fiche(capitaine.session, j.id));
    expect(f.summary.finance).toMatchObject({ earned: '1200', spent: '400', net: '800', ratio: '3.0000' });
    // L'historique conserve l'annulée (statut CANCELLED) et chaque révision.
    expect(f.history.items.find((i) => i.id === c.contribution.id)?.status).toBe('CANCELLED');
    expect(await env.deps.prisma.contributionRevision.count()).toBe(3); // 2 corrections + 1 annulation
    const sums = await oracle();
    expect(sums.get(j.id)).toEqual({ earned: 1200n, spent: 400n });
  });

  it('transactions simultanées : 12 requêtes identiques = 1 ligne ; 12 requêtes distinctes = 12 lignes et total exact', async () => {
    const { capitaine, officier } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    const key = newKey();
    const date0 = iso(daysAgo(1)); // date fixe : l'horloge de test avance en temps réel
    const dup = await Promise.all(
      Array.from({ length: 12 }, () => post(capitaine.session, j.id, 'EXPENSE', '25', { idempotencyKey: key, contributedAt: date0 })),
    );
    expect(
      dup
        .map((r) => r.status)
        .sort()
        .filter((s) => s !== 200 && s !== 201),
    ).toEqual([]);
    expect(await env.deps.prisma.contribution.count()).toBe(1);
    const mixed = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        post(i % 2 ? capitaine.session : officier.session, j.id, i % 3 ? 'CONTRIBUTION' : 'EXPENSE', String(100 + i)),
      ),
    );
    expect(mixed.every((r) => r.status === 201)).toBe(true);
    expect(await env.deps.prisma.contribution.count()).toBe(13);
    const f = await json<Fiche>(await fiche(capitaine.session, j.id));
    const sums = await oracle();
    expect(sums.get(j.id)).toEqual({ earned: BigInt(f.summary.finance.earned), spent: BigInt(f.summary.finance.spent) });
  });

  it('double enregistrement : même clé + mêmes données = même transaction ; même clé + montant, joueur ou catégorie différents = 409', async () => {
    const { capitaine } = await realStaff();
    const a = await member(env, 'alpha', [C.MEMBRE]);
    const b = await member(env, 'bravo', [C.MEMBRE]);
    const key = newKey();
    const date = iso(daysAgo(2));
    const first = await post(capitaine.session, a.id, 'EXPENSE', '77', { idempotencyKey: key, contributedAt: date });
    expect(first.status).toBe(201);
    const same = await post(capitaine.session, a.id, 'EXPENSE', '77', { idempotencyKey: key, contributedAt: date });
    expect([200, 201]).toContain(same.status);
    expect((await post(capitaine.session, a.id, 'EXPENSE', '78', { idempotencyKey: key, contributedAt: date })).status).toBe(409);
    expect((await post(capitaine.session, a.id, 'CONTRIBUTION', '77', { idempotencyKey: key, contributedAt: date })).status).toBe(409);
    expect((await post(capitaine.session, b.id, 'EXPENSE', '77', { idempotencyKey: key, contributedAt: date })).status).toBe(409);
    expect(await env.deps.prisma.contribution.count()).toBe(1);
  });

  it('propriété : sur 60 transactions pseudo-aléatoires (avec corrections et annulations), classement, fiches et tableau de bord == recalcul indépendant', async () => {
    const { capitaine, officier } = await realStaff();
    const players = [];
    for (const n of ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7']) players.push({ name: n, ...(await member(env, n, [C.MEMBRE])) });
    let seed = 20261209;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    const ids: string[] = [];
    for (let i = 0; i < 60; i++) {
      const p = players[rnd(players.length)]!;
      const kind: Kind = rnd(2) ? 'CONTRIBUTION' : 'EXPENSE';
      const amount = String(1 + rnd(5000) * (rnd(10) === 0 ? 10_000_000_000 : 1));
      const r = await json<{ contribution: { id: string } }>(
        await post(capitaine.session, p.id, kind, amount, { contributedAt: iso(daysAgo(rnd(40) + 1)) }),
      );
      ids.push(r.contribution.id);
    }
    for (let i = 0; i < 12; i++) {
      const id = ids[rnd(ids.length)]!;
      const row = await env.deps.prisma.contribution.findUniqueOrThrow({ where: { id } });
      if (row.status !== 'ACTIVE') continue;
      if (rnd(3) === 0) await cancel(officier.session, id, { reason: 'annulation de contrôle', expectedVersion: row.version });
      else
        await correct(officier.session, id, {
          amount: String(1 + rnd(9000)),
          reason: 'correction de contrôle',
          expectedVersion: row.version,
        });
    }
    const sums = await oracle();
    const board = await json<Lb>(await lb(officier.session, '?pageSize=100&sort=ratio'));
    let tEarned = 0n;
    let tSpent = 0n;
    for (const e of board.entries) {
      const user = players.find((p) => p.name === e.displayName) ?? null;
      const key = user ? user.id : null;
      expect(key).not.toBeNull();
      const exp = sums.get(key!)!;
      expect({ n: e.displayName, earned: e.earned, spent: e.spent, net: e.net }).toEqual({
        n: e.displayName,
        earned: exp.earned.toString(),
        spent: exp.spent.toString(),
        net: (exp.earned - exp.spent).toString(),
      });
    }
    for (const exp of sums.values()) {
      tEarned += exp.earned;
      tSpent += exp.spent;
    }
    expect(board.summary).toMatchObject({ earned: tEarned.toString(), spent: tSpent.toString(), net: (tEarned - tSpent).toString() });
    const d = await json<{
      totals?: { earned: string; spent: string; net: string };
      summary?: { earned: string; spent: string; net: string };
    }>(await dash(officier.session));
    const totals = d.totals ?? d.summary;
    expect(totals).toMatchObject({ earned: tEarned.toString(), spent: tSpent.toString(), net: (tEarned - tSpent).toString() });
    // Cohérence interne du classement : ordre exact par produits croisés (ratio décroissant, infini en tête, puis net).
    const cmp = (x: (typeof board.entries)[number], y: (typeof board.entries)[number]) => {
      const ex = BigInt(x.earned);
      const sx = BigInt(x.spent);
      const ey = BigInt(y.earned);
      const sy = BigInt(y.spent);
      const inf = (s: bigint, e: bigint) => s === 0n && e > 0n;
      if (inf(sx, ex) !== inf(sy, ey)) return inf(sx, ex) ? -1 : 1;
      if (!inf(sx, ex)) {
        const l = ex * sy;
        const r = ey * sx;
        if (l !== r) return l > r ? -1 : 1;
      }
      const nx = ex - sx;
      const ny = ey - sy;
      return nx === ny ? 0 : nx > ny ? -1 : 1;
    };
    for (let i = 1; i < board.entries.length; i++) expect(cmp(board.entries[i - 1]!, board.entries[i]!)).toBeLessThanOrEqual(0);
    // Chaque fiche == oracle.
    for (const p of players) {
      const f = await json<Fiche>(await fiche(officier.session, p.id));
      const exp = sums.get(p.id) ?? { earned: 0n, spent: 0n };
      expect(f.summary.finance).toMatchObject({
        earned: exp.earned.toString(),
        spent: exp.spent.toString(),
        net: (exp.earned - exp.spent).toString(),
      });
    }
  });

  it('période personnalisée : seules les transactions de la période comptent (contributions ET dépenses), bornes incluses', async () => {
    const { capitaine } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    const at = (iso8: string) => ({ contributedAt: iso8 });
    await post(capitaine.session, j.id, 'CONTRIBUTION', '100', at('2026-01-10T12:00:00.000Z'));
    await post(capitaine.session, j.id, 'EXPENSE', '40', at('2026-01-10T12:00:00.000Z'));
    await post(capitaine.session, j.id, 'CONTRIBUTION', '900', at('2026-02-20T12:00:00.000Z'));
    await post(capitaine.session, j.id, 'EXPENSE', '300', at('2026-02-20T12:00:00.000Z'));
    const jan = await json<Lb>(await lb(capitaine.session, '?period=custom&from=2026-01-10&to=2026-01-10'));
    expect(jan.entries.find((e) => e.displayName === 'joueur')).toMatchObject({ earned: '100', spent: '40', net: '60' });
    const feb = await json<Lb>(await lb(capitaine.session, '?period=custom&from=2026-02-01&to=2026-02-28'));
    expect(feb.entries.find((e) => e.displayName === 'joueur')).toMatchObject({ earned: '900', spent: '300', net: '600' });
    const all = await json<Lb>(await lb(capitaine.session, '?period=all'));
    expect(all.entries.find((e) => e.displayName === 'joueur')).toMatchObject({ earned: '1000', spent: '340', net: '660' });
  });
});

// ----------------------------------------------------------------------------- 5. fuite d'information et journal d'audit

describe('audit — pas de fuite d’information dans les réponses ni dans le journal', () => {
  it('le classement et le tableau de bord n’exposent ni identifiant Discord, ni enregistreur, ni commentaire ; le journal d’audit ne contient ni montant ni commentaire', async () => {
    const { capitaine } = await realStaff();
    const j = await member(env, 'joueur', [C.MEMBRE]);
    await post(capitaine.session, j.id, 'EXPENSE', '123456', { comment: 'commentaire-secret-xyz' });
    const v = await member(env, 'lecteur', [C.MEMBRE]);
    const board = JSON.stringify(await json(await lb(v.session)));
    const dashboard = JSON.stringify(await json(await dash(v.session)));
    for (const text of [board, dashboard]) {
      expect(text).not.toContain('commentaire-secret-xyz');
      expect(text).not.toContain(capitaine.id);
      expect(text).not.toMatch(/recordedBy|discordId/);
      expect(text).not.toMatch(/"(?:caisse|solde|treasury|balance)"/i);
    }
    const logs = JSON.stringify(await env.deps.prisma.auditLog.findMany());
    expect(logs).not.toContain('commentaire-secret-xyz');
    expect(logs).not.toContain('123456');
    expect(await env.deps.prisma.auditLog.count({ where: { action: 'contribution.created' } })).toBe(1);
  });
});
