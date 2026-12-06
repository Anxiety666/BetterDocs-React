import { beforeEach, describe, expect, it } from 'vitest';
import { resolvePeriod } from '@robrun/core';
import { handleLeaderboard, handleMemberContributions } from '@/server/handlers/contributions';
import { C, call, iso, json, member, newKey, request, setupPhase3, type Env, type LoginResult } from './phase3-helpers';

let env: Env;
beforeEach(async () => {
  env = await setupPhase3();
});

const now = () => env.deps.now();
const hoursAgo = (h: number) => new Date(now().getTime() - h * 3_600_000);

/** Insère directement un don (la création par l'API est testée ailleurs) ; retourne l'identifiant. */
async function seed(discordId: string, amount: string, contributedAt: Date, over: { status?: 'ACTIVE' | 'CANCELLED' } = {}) {
  const row = await env.deps.prisma.contribution.create({
    data: {
      memberDiscordId: discordId,
      amount,
      originalAmount: amount,
      contributedAt,
      idempotencyKey: newKey(),
      recordedByDiscordId: '1'.repeat(18),
      recordedByName: 'seed',
      recordedAt: now(),
    },
  });
  if (over.status === 'CANCELLED') {
    // La base exige une révision pour toute modification : on passe par le même chemin que l'application.
    await env.deps.prisma.contributionRevision.create({
      data: {
        contributionId: row.id,
        kind: 'CANCELLED',
        version: 2,
        previousAmount: amount,
        previousContributedAt: contributedAt,
        reason: 'annulé pour le test',
        byDiscordId: '1'.repeat(18),
        byName: 'seed',
        at: now(),
      },
    });
    await env.deps.prisma.contribution.update({ where: { id: row.id }, data: { status: 'CANCELLED', version: 2 } });
  }
  return row.id;
}

const board = (s: LoginResult, qs = '') => handleLeaderboard(env.deps, request(`/api/contributions/leaderboard${qs}`, call(s)));
interface Board {
  entries: { rank: number; displayName: string; total: string; count: number; inGuild: boolean; memberId: string }[];
  total: number;
  pageCount: number;
  summary: { total: string; contributors: number; count: number };
  period: { kind: string; from: string | null; to: string | null };
}
const names = (b: Board) => b.entries.map((e) => `${e.rank}:${e.displayName}`);

async function roster() {
  const viewer = await member(env, 'lecteur', [C.BOARD]);
  const a = await member(env, 'alpha', [C.MEMBRE]);
  const b = await member(env, 'bravo', [C.MEMBRE]);
  const c = await member(env, 'charlie', [C.MEMBRE]);
  const d = await member(env, 'delta', [C.MEMBRE]);
  return { viewer, a, b, c, d };
}

describe('classement — général', () => {
  it('trie par total décroissant, rang ex æquo (1, 2, 2, 4), totaux et nombres de dons exacts, annulées exclues', async () => {
    const { viewer, a, b, c, d } = await roster();
    await seed(a.id, '500', hoursAgo(5));
    await seed(a.id, '500', hoursAgo(4)); // total 1000, 2 dons
    await seed(b.id, '700', hoursAgo(3));
    await seed(c.id, '700', hoursAgo(2)); // ex æquo avec bravo
    await seed(d.id, '100', hoursAgo(1));
    await seed(d.id, '9999', hoursAgo(1), { status: 'CANCELLED' }); // ne compte pas
    const body = await json<Board>(await board(viewer.session));
    expect(names(body)).toEqual(['1:alpha', '2:bravo', '2:charlie', '4:delta']);
    expect(body.entries[0]).toMatchObject({ total: '1000', count: 2 });
    expect(body.entries[3]).toMatchObject({ total: '100', count: 1 });
    expect(body.summary).toEqual({ total: '2500', contributors: 4, count: 5 });
    expect(body.period.kind).toBe('all');
  });

  it('ne contient que des contributeurs ; un membre dont tout est annulé disparaît ; aucune donnée personnelle n’est exposée', async () => {
    const { viewer, a, b } = await roster();
    await seed(a.id, '10', hoursAgo(2));
    await seed(b.id, '20', hoursAgo(2), { status: 'CANCELLED' });
    const res = await board(viewer.session);
    const text = JSON.stringify(await res.clone().json());
    expect(names(await json<Board>(res))).toEqual(['1:alpha']);
    expect(text).not.toContain('discordId');
    expect(text).not.toContain(a.id);
    expect(text).not.toContain('bio');
  });

  it('la recherche filtre par pseudo Discord, nom affiché ou pseudo ROB RUN SANS changer le rang ; les jokers SQL sont littéraux', async () => {
    const { viewer, a, b, c } = await roster();
    await seed(a.id, '300', hoursAgo(3));
    await seed(b.id, '200', hoursAgo(3));
    await seed(c.id, '100', hoursAgo(3));
    await env.deps.prisma.user.update({ where: { discordId: c.id }, data: { robPseudo: 'Le_Rat%' } });
    const one = await json<Board>(await board(viewer.session, '?q=BRAV'));
    expect(names(one)).toEqual(['2:bravo']); // rang réel conservé
    expect(one.total).toBe(1);
    expect(one.summary.contributors).toBe(3); // totaux indépendants de la recherche
    expect(names(await json<Board>(await board(viewer.session, `?q=${encodeURIComponent('Le_Rat%')}`)))).toEqual(['3:charlie']);
    expect((await json<Board>(await board(viewer.session, '?q=%25'))).entries).toHaveLength(1); // « % » ne signifie pas « tout »
    expect((await json<Board>(await board(viewer.session, '?q=_'))).entries).toHaveLength(1);
    expect((await json<Board>(await board(viewer.session, '?q=zzz'))).entries).toHaveLength(0);
  });

  it('pagination : pages, total, bornes refusées', async () => {
    const { viewer, a, b, c, d } = await roster();
    for (const [i, m] of [a, b, c, d].entries()) await seed(m.id, String(1000 - i * 100), hoursAgo(2));
    const p2 = await json<Board>(await board(viewer.session, '?pageSize=2&page=2'));
    expect(names(p2)).toEqual(['3:charlie', '4:delta']);
    expect(p2.pageCount).toBe(2);
    for (const qs of ['?pageSize=0', '?pageSize=101', '?page=0', '?period=siecle', '?inconnu=1', `?q=${'x'.repeat(65)}`]) {
      expect((await board(viewer.session, qs)).status, qs).toBe(400);
    }
  });

  it('un membre parti reste classé, signalé comme parti', async () => {
    const { viewer, a } = await roster();
    await seed(a.id, '10', hoursAgo(2));
    await env.deps.prisma.user.update({ where: { discordId: a.id }, data: { inGuild: false } });
    expect((await json<Board>(await board(viewer.session))).entries[0]).toMatchObject({ displayName: 'alpha', inGuild: false });
  });
});

describe('classement — périodes', () => {
  it('semaine et mois : seuls les dons dont la DATE tombe dans la période comptent (pas la date d’enregistrement)', async () => {
    const { viewer, a, b } = await roster();
    const week = resolvePeriod({ kind: 'week', now: now() });
    const month = resolvePeriod({ kind: 'month', now: now() });
    if (!week.ok || !month.ok || !week.period.from || !month.period.from) throw new Error('période');
    const justBeforeWeek = new Date(week.period.from.getTime() - 60_000);
    const justAfterWeekStart = new Date(week.period.from.getTime() + 60_000);
    await seed(a.id, '100', justAfterWeekStart);
    await seed(b.id, '900', justBeforeWeek); // semaine précédente
    const w = await json<Board>(await board(viewer.session, '?period=week'));
    expect(names(w)).toEqual(['1:alpha']);
    expect(w.period).toMatchObject({ kind: 'week', from: iso(week.period.from), to: iso(week.period.to!) });
    const all = await json<Board>(await board(viewer.session, '?period=all'));
    expect(names(all)).toEqual(['1:bravo', '2:alpha']);

    // Mois : un don du mois précédent n'y figure pas.
    const justBeforeMonth = new Date(month.period.from.getTime() - 60_000);
    await seed(a.id, '50', justBeforeMonth);
    const m = await json<Board>(await board(viewer.session, '?period=month'));
    expect(m.entries.find((e) => e.displayName === 'alpha')?.total).toBe(justAfterWeekStart >= month.period.from ? '100' : undefined);
    expect(m.entries.every((e) => e.displayName !== 'bravo' || justBeforeWeek >= month.period.from!)).toBe(true);
  });

  it('période personnalisée : jours AAAA-MM-JJ du fuseau du clan, fin incluse, bornes ouvertes acceptées', async () => {
    const { viewer, a, b, c } = await roster();
    await seed(a.id, '1', new Date('2026-03-10T09:00:00Z'));
    await seed(b.id, '2', new Date('2026-03-12T22:30:00Z')); // 23:30 à Paris le 12 → inclus par « to=2026-03-12 »
    await seed(c.id, '4', new Date('2026-03-12T23:30:00Z')); // 00:30 à Paris le 13 → exclu
    const q = (qs: string) => board(viewer.session, `?period=custom&${qs}`);
    expect(names(await json<Board>(await q('from=2026-03-10&to=2026-03-12')))).toEqual(['1:bravo', '2:alpha']);
    expect(names(await json<Board>(await q('from=2026-03-12')))).toEqual(['1:charlie', '2:bravo']);
    expect(names(await json<Board>(await q('to=2026-03-10')))).toEqual(['1:alpha']);
    // Même jour de début et de fin : la journée entière.
    expect(names(await json<Board>(await q('from=2026-03-13&to=2026-03-13')))).toEqual(['1:charlie']);
  });

  it('période invalide : 422 (dates inexistantes, ordre inversé, absence de dates, période trop longue)', async () => {
    const { viewer } = await roster();
    for (const qs of ['from=2026-02-30&to=2026-03-01', 'from=2026-03-10&to=2026-03-01', '', 'from=hier', 'from=2000-01-01&to=2020-01-01']) {
      expect((await board(viewer.session, `?period=custom&${qs}`)).status, qs).toBe(422);
    }
  });
});

describe('classement — permission, présentation', () => {
  it('exige contributions.leaderboard.view ; la fiche d’un membre ne donne le rang qu’avec ce droit', async () => {
    const { a } = await roster();
    await seed(a.id, '10', hoursAgo(2));
    const viewOnly = await member(env, 'vue', [C.VIEW]);
    expect((await board(viewOnly.session)).status).toBe(403);
    const id = (await env.deps.prisma.user.findUniqueOrThrow({ where: { discordId: a.id } })).id;
    const fiche = await json<{ rank?: number }>(
      await handleMemberContributions(env.deps, request(`/api/contributions/members/${id}`, call(viewOnly.session)), id),
    );
    expect(fiche.rank).toBeUndefined();
  });

  it('la réponse ne présente le montant que comme une contribution financière enregistrée (aucun champ d’« activité » ou de score)', async () => {
    const { viewer, a } = await roster();
    await seed(a.id, '10', hoursAgo(2));
    const body = await json<Board>(await board(viewer.session));
    expect(Object.keys(body.entries[0]!).sort()).toEqual(
      ['avatarUrl', 'count', 'displayName', 'inGuild', 'lastContributionAt', 'memberId', 'rank', 'robPseudo', 'total', 'username'].sort(),
    );
  });
});
