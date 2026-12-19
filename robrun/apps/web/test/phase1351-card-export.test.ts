import { writeFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { identity as idy, progression as pg, resetLocalRateLimits } from '@robrun/core';
import { handleIdentityCard } from '@/server/handlers/identity-card';
import { testPrisma } from '../../../test-support/db';
import { member, request, setupPhase2, type Env } from './phase2-helpers';

/** Carte exportable (13.5.1) : PNG réel, vue publique même avec le droit financier, options, paramètres inconnus, 401/403. */
const R_VIEW = '735000000000000421';
const R_FIN = '735000000000000422';
const R_NONE = '735000000000000423';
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
    [R_VIEW, ['profile.view']],
    [R_FIN, ['profile.view', 'contributions.view']],
    [R_NONE, ['dashboard.view']],
  ] as const) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 40);
    await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 40 } });
    await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  await pg.saveSettings(db(), { enabled: true, rankingsEnabled: true }, actor);
});

const uid = async (m: { id: string }) => (await db().user.findUniqueOrThrow({ where: { discordId: m.id }, select: { id: true } })).id;
const get = (s: { cookie?: string | null }, qs = '') =>
  handleIdentityCard(env.deps, request(`/api/identity/card${qs}`, { cookie: s.cookie! }));

describe('carte exportable', () => {
  it('401 sans session, 403 sans profile.view, PNG valide sinon, jamais en cache', async () => {
    const none = await member(env, 'none', [R_NONE]);
    expect((await handleIdentityCard(env.deps, request('/api/identity/card'))).status).toBe(401);
    expect((await get(none.session)).status).toBe(403);
    const m = await member(env, 'joueur', [R_VIEW]);
    await db().progressionProfile.create({ data: { userId: await uid(m), visibility: 'PRIVATE' } });
    const res = await get(m.session, '?avatar=0&download=1');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(res.headers.get('content-disposition')).toContain('attachment');
    const buf = Buffer.from(await res.arrayBuffer());
    expect([...buf.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(buf.length).toBeGreaterThan(5_000);
    if (process.env.CARD_DUMP) writeFileSync(process.env.CARD_DUMP, buf);
  });

  it('refuse un paramètre inconnu (pas de membre cible possible)', async () => {
    const m = await member(env, 'joueur', [R_VIEW]);
    expect((await get(m.session, '?userId=abc')).status).toBe(400);
  });
});

describe('modèle exporté : toujours la vue publique', () => {
  it('le niveau exporté ignore l’expérience financière, même pour un membre qui a contributions.view', async () => {
    const m = await member(env, 'riche', [R_FIN]);
    const id = await uid(m);
    await db().progressionProfile.create({ data: { userId: id, visibility: 'PRIVATE' } });
    await db().xpEvent.create({
      data: { userId: id, ruleKey: 'contribution.validated', sourceRef: 'fx1', points: 9_000, kind: 'AWARD', occurredAt: new Date() },
    });
    const full = await pg.getPlayerCard(db(), { userId: id, canFinance: true }, id);
    const pub = await idy.buildExportModel(db(), id, idy.DEFAULT_EXPORT_OPTIONS);
    expect(full!.level).toBeGreaterThan(pub!.level);
    expect(pub!.level).toBe((await pg.getPlayerCard(db(), { userId: id, canFinance: false }, id, new Date(), { publicOnly: true }))!.level);
  });

  it('les options décochées retirent avatar, titre, spécialités, trophées et devise', async () => {
    const m = await member(env, 'joueur', [R_VIEW]);
    const id = await uid(m);
    await db().progressionProfile.create({ data: { userId: id, visibility: 'PRIVATE' } });
    await db().identityProfile.create({ data: { userId: id, bio: 'Ma devise' } });
    const off = { avatar: false, banner: false, title: false, specialties: false, trophies: false, bio: false };
    const model = await idy.buildExportModel(db(), id, off);
    expect(model).toMatchObject({ avatarUrl: null, banner: null, title: null, specialties: [], trophies: [], bio: null });
    const on = await idy.buildExportModel(db(), id, { ...off, bio: true, avatar: true });
    expect(on!.bio).toBe('Ma devise');
    expect(on!.avatarUrl).toMatch(/^https:\/\/cdn\.discordapp\.com\//);
    expect(on!.avatarUrl).not.toContain('.gif');
  });
});
