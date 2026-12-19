import { beforeEach, describe, expect, it } from 'vitest';
import { progression as pg, resetLocalRateLimits } from '@robrun/core';
import { handleProgressionLeaderboard, handleProgressionSeasons } from '@/server/handlers/progression';
import { testPrisma } from '../../../test-support/db';
import { member, request, setupPhase2, json, type Env } from './phase2-helpers';

/** Cartes de joueur dans les listes (13.5.1) : même visibilité que la fiche, avatars réservés à `members.view`, jamais de membre privé. */
const R_PLAIN = '735000000000000411';
const R_MEMBERS = '735000000000000412';
let env: Env;
const db = () => env.deps.prisma;
const actor = { discordId: '1', name: 'test' };

beforeEach(async () => {
  resetLocalRateLimits();
  env = await setupPhase2();
  await testPrisma().$executeRawUnsafe(
    'TRUNCATE "XpEvent","TrophyAward","ProgressionProfile","ProgressionSettings","IdentityProfile","IdentityCosmeticOverride","RateLimitBucket" CASCADE',
  );
  for (const [id, perms] of [
    [R_PLAIN, ['profile.view']],
    [R_MEMBERS, ['profile.view', 'members.view']],
  ] as const) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 40);
    await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 40 } });
    await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  await pg.saveSettings(db(), { enabled: true, rankingsEnabled: true }, actor);
});

const uid = async (m: { id: string }) => (await db().user.findUniqueOrThrow({ where: { discordId: m.id }, select: { id: true } })).id;

interface Board {
  rows: { userId: string; name: string }[];
  cards: Record<string, { level: number; avatarUrl?: string | null; frame: { id: string } }>;
}

describe('classement : cartes jointes', () => {
  it('renvoie une carte par membre visible ; avatar seulement avec members.view ; membre privé absent', async () => {
    const plain = await member(env, 'plain', [R_PLAIN]);
    const staff = await member(env, 'staff', [R_MEMBERS]);
    const hidden = await member(env, 'hidden', [R_PLAIN]);
    const ids = { plain: await uid(plain), staff: await uid(staff), hidden: await uid(hidden) };
    for (const [u, vis, pts] of [
      [ids.plain, 'CLAN', 30],
      [ids.staff, 'CLAN', 20],
      [ids.hidden, 'PRIVATE', 50],
    ] as const) {
      await db().progressionProfile.upsert({
        where: { userId: u },
        create: { userId: u, visibility: vis },
        update: { visibility: vis },
      });
      await db().xpEvent.create({
        data: {
          userId: u,
          ruleKey: 'academy.module',
          sourceRef: `c-${u}`,
          points: pts,
          kind: 'AWARD',
          occurredAt: new Date(),
        },
      });
    }
    const get = (s: typeof plain.session) =>
      handleProgressionLeaderboard(env.deps, request('/api/progression/leaderboard?board=xp', { cookie: s.cookie! }));
    const a = await json<Board>(await get(plain.session));
    expect(a.rows.length).toBeGreaterThan(0);
    expect(Object.keys(a.cards)).not.toContain(ids.hidden);
    for (const c of Object.values(a.cards)) expect(c.avatarUrl ?? null).toBeNull();
    const b = await json<Board>(await get(staff.session));
    expect(Object.keys(b.cards)).toContain(ids.plain);
    expect(b.cards[ids.plain]!.avatarUrl ?? null).not.toBeNull();
  });

  it('saisons : la réponse porte des cartes et aucun identifiant Discord', async () => {
    const plain = await member(env, 'plain', [R_PLAIN]);
    const res = await handleProgressionSeasons(env.deps, request('/api/progression/seasons', { cookie: plain.session.cookie! }));
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('"cards"');
    expect(body).not.toContain(plain.id);
  });
});
