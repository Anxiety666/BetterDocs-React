import { beforeEach, describe, expect, it } from 'vitest';
import { TROPHIES, progression as pg, resetLocalRateLimits, trophyFinancial } from '@robrun/core';
import {
  handleAdminProgression,
  handleAdminProgressionManual,
  handleAdminProgressionSettings,
  handleProgressionMember,
  handleProgressionOverview,
  handleProgressionVisibility,
} from '@/server/handlers/progression';
import { testPrisma } from '../../../test-support/db';
import { call, json, member, request, setupPhase2, type Env, type LoginResult } from './phase2-helpers';

/** API de la progression (13.3) : 401, 403, CSRF/origine, schéma strict, confidentialité financière, rôle retiré en cours de session, Discord indisponible. */
const R_OTHER = '730000000000000401';
const R_VIEW = '730000000000000402';
const R_MEMBERS = '730000000000000403';
const R_FIN = '730000000000000404';
const R_ADMIN_READ = '730000000000000405';
const R_ADMIN_WRITE = '730000000000000406';
let env: Env;
const db = () => env.deps.prisma;
const actor = { discordId: '1', name: 'test' };

beforeEach(async () => {
  resetLocalRateLimits();
  env = await setupPhase2();
  await testPrisma().$executeRawUnsafe(
    'TRUNCATE "XpEvent","TrophyAward","ChallengeCompletion","SeasonResult","Season","ProgressionProfile","ProgressionNotice","CollectiveGoal","Challenge","ProgressionSettings","XpRuleOverride","RateLimitBucket" CASCADE',
  );
  for (const [id, perms] of [
    [R_OTHER, ['dashboard.view']],
    [R_VIEW, ['profile.view']],
    [R_MEMBERS, ['profile.view', 'members.view']],
    [R_FIN, ['profile.view', 'members.view', 'contributions.view']],
    [R_ADMIN_READ, ['profile.view', 'settings.view']],
    [R_ADMIN_WRITE, ['profile.view', 'settings.view', 'settings.manage']],
  ] as const) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 40);
    await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 40 } });
    await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  await pg.saveSettings(db(), { enabled: true, rankingsEnabled: true }, actor);
});

const R = (path: string, s: LoginResult | null, method = 'GET', body?: unknown, extra: Parameters<typeof request>[1] = {}) =>
  request(path, {
    method,
    ...(s ? (method === 'GET' ? { cookie: s.cookie! } : call(s)) : {}),
    ...(body !== undefined ? { body } : {}),
    ...extra,
  });

describe('lecture (profile.view)', () => {
  it('401 sans session, 403 sans profile.view, 200 avec', async () => {
    const nobody = await member(env, 'nobody', [R_OTHER]);
    const viewer = await member(env, 'viewer', [R_VIEW]);
    expect((await handleProgressionOverview(env.deps, R('/api/progression', null))).status).toBe(401);
    expect((await handleProgressionOverview(env.deps, R('/api/progression', nobody.session))).status).toBe(403);
    const res = await handleProgressionOverview(env.deps, R('/api/progression', viewer.session));
    expect(res.status).toBe(200);
    expect((await json<{ enabled: boolean }>(res)).enabled).toBe(true);
  });
});

describe('écriture du membre : CSRF, origine, schéma strict', () => {
  it('visibilité : refus sans jeton, hors origine, champ inconnu ou valeur invalide ; enregistrée sinon', async () => {
    const viewer = await member(env, 'viewer', [R_VIEW]);
    const post = (body: unknown, extra: Parameters<typeof request>[1] = {}, s: LoginResult | null = viewer.session) =>
      handleProgressionVisibility(env.deps, R('/api/progression/visibility', s, 'POST', body, extra));
    expect((await post({ visibility: 'CLAN' }, {}, null)).status).toBe(401);
    expect((await post({ visibility: 'CLAN' }, { csrf: 'faux' })).status).toBe(403);
    expect((await post({ visibility: 'CLAN' }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await post({ visibility: 'PUBLIC' })).status).toBe(400);
    expect((await post({ visibility: 'CLAN', extra: 1 })).status).toBe(400);
    expect((await post({ visibility: 'CLAN' })).status).toBe(200);
    expect(
      (
        await db().progressionProfile.findUniqueOrThrow({
          where: { userId: (await db().user.findFirstOrThrow({ where: { discordId: viewer.id } })).id },
        })
      ).visibility,
    ).toBe('CLAN');
  });
});

describe('fiche d’un autre membre : droits, choix du membre, aucune donnée financière indirecte', () => {
  it('members.view exigé ; membre « Privé » = 404 ; trophée financier jamais montré sans contributions.view', async () => {
    const target = await member(env, 'cible', [R_VIEW]);
    const nosy = await member(env, 'curieux', [R_VIEW]);
    const reader = await member(env, 'lecteur', [R_MEMBERS]);
    const finance = await member(env, 'finance', [R_FIN]);
    const userId = async (discordId: string) => (await db().user.findFirstOrThrow({ where: { discordId } })).id;
    const tid = await userId(target.id);
    const get = (s: LoginResult | null) => handleProgressionMember(env.deps, R(`/api/progression/members/${tid}`, s), tid);
    expect((await get(null)).status).toBe(401);
    expect((await get(nosy.session)).status).toBe(403);
    // Privé par défaut : même réponse qu'un compte inexistant.
    expect((await get(reader.session)).status).toBe(404);
    expect((await handleProgressionMember(env.deps, R('/api/progression/members/inconnu', reader.session), 'inconnu')).status).toBe(404);

    await pg.setVisibility(db(), tid, 'CLAN');
    const money = TROPHIES.find((t) => trophyFinancial(t));
    expect(money).toBeDefined();
    await db().trophyAward.create({ data: { userId: tid, trophyKey: money!.key, tier: 1 } });
    await pg.setShowcase(db(), { userId: tid, canFinance: true }, [money!.key]);

    const asReader = await get(reader.session);
    expect(asReader.status).toBe(200);
    expect(await asReader.text()).not.toContain(money!.key);
    const asFinance = await get(finance.session);
    expect(asFinance.status).toBe(200);
    expect(await asFinance.text()).toContain(money!.key);
  });
});

describe('administration : settings.view / settings.manage (en direct)', () => {
  it('lecture 403 sans settings.view ; écriture 403 avec settings.view seul ; motif obligatoire pour une attribution manuelle', async () => {
    const viewer = await member(env, 'viewer', [R_VIEW]);
    const reader = await member(env, 'lecteur', [R_ADMIN_READ]);
    const admin = await member(env, 'admin', [R_ADMIN_WRITE]);
    expect((await handleAdminProgression(env.deps, R('/api/admin/progression', null))).status).toBe(401);
    expect((await handleAdminProgression(env.deps, R('/api/admin/progression', viewer.session))).status).toBe(403);
    expect((await handleAdminProgression(env.deps, R('/api/admin/progression', reader.session))).status).toBe(200);
    const settings = (s: LoginResult, body: unknown, extra: Parameters<typeof request>[1] = {}) =>
      handleAdminProgressionSettings(env.deps, R('/api/admin/progression/settings', s, 'PUT', body, extra));
    expect((await settings(reader.session, { rankingsEnabled: false })).status).toBe(403);
    expect((await settings(admin.session, { rankingsEnabled: false }, { csrf: 'faux' })).status).toBe(403);
    expect((await settings(admin.session, { rankingsEnabled: false }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await settings(admin.session, { inconnu: true })).status).toBe(400);
    expect((await settings(admin.session, { notifyChannelId: 'pas-un-identifiant' })).status).toBe(400);
    // Phase 13.3.1 : un salon inexistant est refusé AVANT enregistrement (contrôle en direct).
    expect((await settings(admin.session, { notifyChannelId: '123456789012345678' })).status).toBe(422);
    expect((await db().progressionSettings.findUnique({ where: { id: 1 } }))?.notifyChannelId ?? null).toBeNull();
    expect((await settings(admin.session, { minAttendeesForXp: 999 })).status).toBe(422);
    expect((await settings(admin.session, { rankingsEnabled: false })).status).toBe(200);

    const target = await member(env, 'cible', [R_VIEW]);
    const tid = (await db().user.findFirstOrThrow({ where: { discordId: target.id } })).id;
    const manual = (body: unknown) =>
      handleAdminProgressionManual(env.deps, R('/api/admin/progression/awards', admin.session, 'POST', body));
    const K = 'cle-attribution-0001';
    expect((await manual({ userId: tid, points: 50, reason: '' })).status).toBe(400); // clé d'idempotence obligatoire
    expect((await manual({ userId: tid, points: 50, reason: '', idempotencyKey: K })).status).toBe(422);
    expect((await manual({ userId: tid, points: 50, reason: 'ok', idempotencyKey: K })).status).toBe(422);
    expect((await manual({ userId: tid, points: 0, reason: 'Motif suffisant', idempotencyKey: K })).status).toBe(422);
    const before = await db().xpEvent.count();
    expect((await manual({ userId: tid, points: 50, reason: 'Aide à une opération', idempotencyKey: K })).status).toBe(200);
    expect(await db().xpEvent.count()).toBe(before + 1);
    // Double soumission : même clé et mêmes données = aucune écriture de plus ; autres données = 409.
    const again = await manual({ userId: tid, points: 50, reason: 'Aide à une opération', idempotencyKey: K });
    expect(again.status).toBe(200);
    expect(((await again.json()) as { replay: boolean }).replay).toBe(true);
    expect(await db().xpEvent.count()).toBe(before + 1);
    expect((await manual({ userId: tid, points: 60, reason: 'Aide à une opération', idempotencyKey: K })).status).toBe(409);
  });

  it('rôle retiré en cours de session : refus immédiat ; Discord indisponible : 503, aucune écriture', async () => {
    const admin = await member(env, 'admin', [R_ADMIN_WRITE]);
    const tid = (await db().user.findFirstOrThrow({ where: { discordId: admin.id } })).id;
    const manual = () =>
      handleAdminProgressionManual(
        env.deps,
        R('/api/admin/progression/awards', admin.session, 'POST', {
          userId: tid,
          points: 10,
          reason: 'Motif suffisant',
          idempotencyKey: 'cle-attribution-0002',
        }),
      );
    env.fake.down = true;
    expect((await manual()).status).toBe(503);
    env.fake.down = false;
    env.fake.members.get(admin.id)!.roles = [];
    expect((await manual()).status).toBe(403);
    expect(await db().xpEvent.count({ where: { kind: 'MANUAL' } })).toBe(0);
  });
});

describe('fuites indirectes de l’expérience financière', () => {
  const fin = (userId: string, points: number) =>
    db().xpEvent.create({
      data: { userId, ruleKey: 'contribution.validated', sourceRef: `t:${userId}:${points}`, points, occurredAt: new Date() },
    });
  const userId = async (discordId: string) => (await db().user.findFirstOrThrow({ where: { discordId } })).id;

  it('niveau, titre et trophées dérivés du niveau : invisibles sans contributions.view quand seule l’expérience financière les justifie', async () => {
    const target = await member(env, 'riche', [R_VIEW]);
    const reader = await member(env, 'lecteur', [R_MEMBERS]);
    const finance = await member(env, 'finance', [R_FIN]);
    const tid = await userId(target.id);
    await pg.setVisibility(db(), tid, 'CLAN');
    await fin(tid, 30000);
    await db().trophyAward.create({ data: { userId: tid, trophyKey: 'ascension', tier: 1 } }); // dérivé du niveau
    await db().progressionProfile.update({ where: { userId: tid }, data: { equippedTitle: 'veteran', showcase: ['ascension'] } });
    const get = async (s: LoginResult) => {
      const r = await handleProgressionMember(env.deps, R(`/api/progression/members/${tid}`, s), tid);
      expect(r.status).toBe(200);
      return (await r.json()) as { level: number; title: string | null; recent: unknown[]; showcase: unknown[] };
    };
    const asReader = await get(reader.session);
    expect(asReader.level).toBe(1);
    expect(asReader.title).toBeNull();
    expect(asReader.recent).toHaveLength(0);
    expect(asReader.showcase).toHaveLength(0);
    const asFinance = await get(finance.session);
    expect(asFinance.level).toBeGreaterThan(20);
    expect(asFinance.title).toBe('Vétéran');
  });

  it('le classement des trophées ne compte pas les trophées dérivés de l’expérience complète', async () => {
    const a = await member(env, 'a', [R_VIEW]);
    const b = await member(env, 'b', [R_VIEW]);
    const aid = await userId(a.id);
    const bid = await userId(b.id);
    await pg.setVisibility(db(), aid, 'CLAN');
    await pg.setVisibility(db(), bid, 'CLAN');
    await db().trophyAward.create({ data: { userId: aid, trophyKey: 'ascension', tier: 1 } });
    const board = await pg.getLeaderboard(db(), { userId: bid, canFinance: false }, 'trophies');
    expect(JSON.stringify(board)).not.toContain(aid);
  });

  it('l’administration sans contributions.view ne voit ni règle, ni attribution, ni alerte financières', async () => {
    const reader = await member(env, 'lecteur', [R_ADMIN_READ]);
    const t = await member(env, 'cible', [R_VIEW]);
    const tid = await userId(t.id);
    await fin(tid, 900); // > 500 en 24 h : déclencherait « gain très rapide »
    const body = (await (await handleAdminProgression(env.deps, R('/api/admin/progression', reader.session))).json()) as {
      rules: { key: string }[];
      awards: unknown[];
      abuse: unknown[];
    };
    expect(body.rules.some((r) => r.key.startsWith('contribution.'))).toBe(false);
    expect(body.awards).toHaveLength(0);
    expect(body.abuse).toHaveLength(0);
  });

  it('la célébration de montée de niveau reste visible après une synchronisation (marqueur « vu » séparé)', async () => {
    const m = await member(env, 'joueur', [R_VIEW]);
    const uid = await userId(m.id);
    await pg.setVisibility(db(), uid, 'CLAN');
    await db().xpEvent.create({
      data: {
        userId: uid,
        ruleKey: 'manual.award',
        sourceRef: 'm1',
        points: 3000,
        kind: 'MANUAL',
        occurredAt: new Date(),
        reason: 'Jeu de test',
        actorDiscordId: '1',
      },
    });
    const ov = (await (await handleProgressionOverview(env.deps, R('/api/progression', m.session))).json()) as { celebrate: unknown };
    expect(ov.celebrate).not.toBeNull();
    await pg.markLevelSeen(db(), uid);
    const after = (await (await handleProgressionOverview(env.deps, R('/api/progression', m.session))).json()) as { celebrate: unknown };
    expect(after.celebrate).toBeNull();
  });
});
