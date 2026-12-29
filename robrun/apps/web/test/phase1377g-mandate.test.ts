import { beforeEach, describe, expect, it } from 'vitest';
import {
  analyzeServer,
  applyPlan,
  autonomyMandate,
  monitorOnce,
  saveAutopilotSettings,
  type CenterActor,
  type InstallPlan,
} from '@robrun/core';
import { centerDeps } from '@/server/handlers/discord-center';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, setup, type Env } from './helpers';

/**
 * PHASE 13.7.7 (sécurité) — MANDAT de l'autonomie : les corrections automatiques ne valent que tant que l'administrateur qui les a autorisées
 * est toujours membre ET détient ses droits. Régressions : valeurs NULL, propositions incomplètes, corrections simultanées, plan périmé.
 */
const db = () => testPrisma();
let env: Env;
let seq = 0;
const key = () => `autopilot-mandate-${String(++seq).padStart(6, '0')}-abcdefghij`;
const R_STAFF = '780000000000000001';
const STAFF_PERMS = [
  'contributions.history.view',
  'treasury.history.view',
  'members.details.view',
  'events.view',
  'events.update',
  'intel.view',
  'intel.manage',
  'bot.status.view',
  'settings.view',
  'discord.tickets.view',
  'discord.recruitment.view',
];
const R_BOT = '780000000000000002';
const R_ADMIN = '780000000000000003';
const ADMIN_ID = '770000000000000009';
const ACTOR: CenterActor = { userId: 'user-owner', discordId: OWNER_ID, username: 'fondateur', ip: null };
const ADMIN: CenterActor = { userId: 'user-admin', discordId: ADMIN_ID, username: 'admin', ip: null };
const deps = () => centerDeps(env.deps);
const mdeps = (owners: string[] = [OWNER_ID]) => ({ ...deps(), ownerDiscordIds: owners });

async function openWrites() {
  await db().managerSettings.upsert({
    where: { id: 'manager' },
    update: { writeEnabled: true },
    create: { id: 'manager', writeEnabled: true },
  });
}
const analyze = async (): Promise<InstallPlan> => {
  const r = await analyzeServer(deps(), ACTOR, true, { mode: 'ESSENTIAL' });
  if (!r.ok) throw new Error(`analyse refusée : ${r.code}`);
  return r.plan;
};
async function brokenInstall() {
  await openWrites();
  const plan = await analyze();
  const r = await applyPlan(deps(), ACTOR, true, {
    mode: plan.mode,
    optionalSlots: [],
    activate: true,
    planHash: plan.hash,
    idempotencyKey: key(),
    canAdvanced: true,
  });
  expect(r.ok).toBe(true);
  const victim = (r.ok ? r.report : null)!.channels.find((c) => c.slot === 'etat-bot')!;
  env.fake.channels.delete(victim.id!);
}
async function adminUser(perms: string[], inGuild = true) {
  await db().discordRole.create({ data: { id: R_ADMIN, name: 'Admin', position: 20 } });
  await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: R_ADMIN, permission })) });
  await db().user.create({ data: { id: 'user-admin', discordId: ADMIN_ID, username: 'admin', roleIds: [R_ADMIN], inGuild } });
}
const BOTH = ['automation.manage', 'discord.channels.manage'];
const autofixCall = async (id: string) => {
  const rows = await db().$queryRaw<
    { r: { applied: boolean; reason?: string } }[]
  >`SELECT public."robrun_autopilot_autofix"(${id}, ARRAY[${OWNER_ID}]::text[]) AS r`;
  return rows[0]!.r;
};

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.addRole(R_STAFF, 'Etat-major', 30);
  await db().discordRole.create({ data: { id: R_STAFF, name: 'Etat-major', position: 30 } });
  await db().rolePermission.createMany({ data: STAFF_PERMS.map((permission) => ({ roleId: R_STAFF, permission })) });
  env.fake.guildOwnerId = OWNER_ID;
  env.fake.addRole(R_BOT, 'El Zobbot', 10, {
    permissions: String((1n << 4n) | (1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n)),
    managed: true,
    tags: { bot_id: '990000000000000001' },
  });
  env.fake.botRoles = [R_BOT];
});

describe('mandat de l’autonomie (autorisation permanente)', () => {
  it('sans administrateur ayant autorisé l’autonomie : aucune correction automatique', async () => {
    await brokenInstall();
    expect((await autonomyMandate(deps(), [OWNER_ID])).reason).toBe('aucun_mandat');
    await db().autopilotSettings.update({ where: { id: 'autopilot' }, data: { autonomy: 'CONTROLLED', autoKinds: ['disable'] } });
    const w = await monitorOnce(mdeps(), { force: true });
    expect(w.autoApplied).toBe(0);
    expect((await db().automationConfig.findUniqueOrThrow({ where: { key: 'tech_bot' } })).enabled).toBe(true);
  });

  it('un administrateur principal membre du serveur : le mandat est valide et la correction a lieu', async () => {
    await brokenInstall();
    await db().user.create({ data: { id: 'user-owner', discordId: OWNER_ID, username: 'fondateur', roleIds: [], inGuild: true } });
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'CONTROLLED', autoKinds: ['disable'] });
    expect((await autonomyMandate(deps(), [OWNER_ID])).valid).toBe(true);
    expect((await monitorOnce(mdeps(), { force: true })).autoApplied).toBeGreaterThan(0);
  });

  it('droits retirés à l’administrateur : plus aucune correction, constat conservé « à valider »', async () => {
    await brokenInstall();
    await adminUser(BOTH);
    await saveAutopilotSettings(deps(), ADMIN, { autonomy: 'CONTROLLED', autoKinds: ['disable'] });
    expect((await autonomyMandate(deps(), [OWNER_ID])).valid).toBe(true);
    await db().rolePermission.deleteMany({ where: { roleId: R_ADMIN, permission: 'discord.channels.manage' } });
    const m = await autonomyMandate(deps(), [OWNER_ID]);
    expect(m).toMatchObject({ valid: false, reason: 'droits_retires' });
    const w = await monitorOnce(mdeps(), { force: true });
    expect(w.autoApplied).toBe(0);
    expect(w.prepared).toBeGreaterThan(0);
    expect((await db().automationConfig.findUniqueOrThrow({ where: { key: 'tech_bot' } })).enabled).toBe(true);
    expect(await db().autopilotDecision.count({ where: { kind: 'mandate' } })).toBe(1);
    await monitorOnce(mdeps(), { force: true });
    expect(await db().autopilotDecision.count({ where: { kind: 'mandate' } })).toBe(1);
  });

  it('administrateur qui a quitté le serveur : mandat révoqué', async () => {
    await brokenInstall();
    await adminUser(BOTH);
    await saveAutopilotSettings(deps(), ADMIN, { autonomy: 'CONTROLLED', autoKinds: ['disable'] });
    await db().user.update({ where: { discordId: ADMIN_ID }, data: { inGuild: false } });
    expect(await autonomyMandate(deps(), [OWNER_ID])).toMatchObject({ valid: false, reason: 'membre_absent' });
    expect((await monitorOnce(mdeps(), { force: true })).autoApplied).toBe(0);
  });

  it('un seul des deux droits ne suffit pas', async () => {
    await adminUser(['automation.manage']);
    await saveAutopilotSettings(deps(), ADMIN, { autonomy: 'CONTROLLED' });
    expect((await autonomyMandate(deps(), [])).reason).toBe('droits_retires');
  });
});

describe('fonction SQL de correction : propositions incomplètes, NULL et concurrence', () => {
  async function preparedFinding() {
    await db().user.upsert({
      where: { discordId: OWNER_ID },
      update: { inGuild: true },
      create: { id: 'user-owner', discordId: OWNER_ID, username: 'fondateur', roleIds: [], inGuild: true },
    });
    await brokenInstall();
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'ASSIST', autoKinds: ['disable'] });
    await monitorOnce(mdeps(), { force: true });
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'CONTROLLED', autoKinds: ['disable'] });
    return db().autopilotFinding.findFirstOrThrow({
      where: { status: 'PREPARED', automationKey: 'tech_bot', proposal: { path: ['kind'], equals: 'disable' } },
    });
  }

  it('proposition incomplète, nulle, périmée ou future : refus, la configuration n’est jamais modifiée', async () => {
    await brokenInstall();
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'CONTROLLED', autoKinds: ['rebind'] });
    const other = [...env.fake.channels.values()][0]!.id;
    const before = (await db().automationConfig.findUniqueOrThrow({ where: { key: 'tech_bot' } })).channelId;
    const now = Date.now();
    const iso = (ms: number) => new Date(ms).toISOString();
    const cases: Record<string, { slot: string | null; proposal: unknown }> = {
      sansSalon: { slot: 'etat-bot', proposal: { kind: 'rebind', verifiedAt: iso(now) } },
      salonNul: { slot: 'etat-bot', proposal: { kind: 'rebind', channelId: null, verifiedAt: iso(now) } },
      sansDate: { slot: 'etat-bot', proposal: { kind: 'rebind', channelId: other } },
      dateNulle: { slot: 'etat-bot', proposal: { kind: 'rebind', channelId: other, verifiedAt: null } },
      dateIllisible: { slot: 'etat-bot', proposal: { kind: 'rebind', channelId: other, verifiedAt: 'pas-une-date' } },
      verifieeTropTot: { slot: 'etat-bot', proposal: { kind: 'rebind', channelId: other, verifiedAt: iso(now - 3_600_000) } },
      verifieeDansLeFutur: { slot: 'etat-bot', proposal: { kind: 'rebind', channelId: other, verifiedAt: iso(now + 3_600_000) } },
      sansEmplacement: { slot: null, proposal: { kind: 'rebind', channelId: other, verifiedAt: iso(now) } },
      proposalVide: { slot: 'etat-bot', proposal: {} },
    };
    for (const [name, c] of Object.entries(cases)) {
      const f = await db().autopilotFinding.create({
        data: {
          dedupeKey: `test:${name}`,
          code: 'channel_missing',
          severity: 'critical',
          automationKey: 'tech_bot',
          slot: c.slot,
          message: 'x',
          fix: 'rebind',
          proposal: c.proposal as never,
          status: 'PREPARED',
        },
      });
      expect((await autofixCall(f.id)).applied, name).toBe(false);
    }
    const noProposal = await db().autopilotFinding.create({
      data: {
        dedupeKey: 'test:null',
        code: 'channel_missing',
        severity: 'critical',
        automationKey: 'tech_bot',
        slot: 'etat-bot',
        message: 'x',
        fix: 'rebind',
        status: 'PREPARED',
      },
    });
    expect((await autofixCall(noProposal.id)).applied).toBe(false);
    expect((await db().automationConfig.findUniqueOrThrow({ where: { key: 'tech_bot' } })).channelId).toBe(before);
  });

  it('correction qui ne correspond pas au constat : refus', async () => {
    const f = await preparedFinding();
    await db().autopilotFinding.update({ where: { id: f.id }, data: { fix: 'rebind' } });
    expect((await autofixCall(f.id)).applied).toBe(false);
  });

  it('deux corrections simultanées du même constat : une seule est appliquée', async () => {
    const f = await preparedFinding();
    const [a, b] = await Promise.all([autofixCall(f.id), autofixCall(f.id)]);
    expect([a.applied, b.applied].filter(Boolean)).toHaveLength(1);
    expect(await db().autopilotDecision.count({ where: { kind: 'autofix', auto: true } })).toBe(1);
  });

  const callNoOwners = async (id: string) => {
    const rows = await db().$queryRaw<
      { r: { applied: boolean; reason?: string } }[]
    >`SELECT public."robrun_autopilot_autofix"(${id}, ARRAY[]::text[]) AS r`;
    return rows[0]!.r;
  };

  it('mandat contrôlé EN BASE : titulaire parti, droits retirés ou liste des administrateurs principaux absente = refus', async () => {
    const f = await preparedFinding();
    // Administrateur principal non transmis et sans rôle : refus en SQL.
    expect(await callNoOwners(f.id)).toMatchObject({ applied: false, reason: 'mandat_invalide' });
    // Transmis, mais parti du serveur : refus.
    await db().user.update({ where: { discordId: OWNER_ID }, data: { inGuild: false } });
    expect(await autofixCall(f.id)).toMatchObject({ applied: false, reason: 'mandat_invalide' });
    await db().user.update({ where: { discordId: OWNER_ID }, data: { inGuild: true } });
    // Revenu : la correction a lieu une seule fois.
    expect((await autofixCall(f.id)).applied).toBe(true);
  });

  it('titulaire par rôles : retirer UNE des deux permissions révoque immédiatement la correction suivante', async () => {
    await db().discordRole.create({ data: { id: R_ADMIN, name: 'Admin', position: 20 } });
    await db().rolePermission.createMany({ data: BOTH.map((permission) => ({ roleId: R_ADMIN, permission })) });
    await db().user.create({ data: { id: 'user-admin', discordId: ADMIN_ID, username: 'admin', roleIds: [R_ADMIN], inGuild: true } });
    const f = await preparedFinding();
    await db().autopilotDecision.create({
      data: { kind: 'autonomy', auto: false, actor: ADMIN_ID, summary: 'autonomie réglée par un administrateur' },
    });
    await db().rolePermission.delete({ where: { roleId_permission: { roleId: R_ADMIN, permission: 'discord.channels.manage' } } });
    expect(await callNoOwners(f.id)).toMatchObject({ applied: false, reason: 'mandat_invalide' });
    await db().rolePermission.create({ data: { roleId: R_ADMIN, permission: 'discord.channels.manage' } });
    expect((await callNoOwners(f.id)).applied).toBe(true);
  });

  it('arrêt d’urgence et suspension : refus en base, sans écriture', async () => {
    const f = await preparedFinding();
    await saveAutopilotSettings(deps(), ACTOR, { emergencyStop: true });
    expect(await autofixCall(f.id)).toMatchObject({ applied: false, reason: 'arret_urgence' });
    await saveAutopilotSettings(deps(), ACTOR, { emergencyStop: false });
    expect((await db().automationConfig.findUniqueOrThrow({ where: { key: 'tech_bot' } })).enabled).toBe(true);
  });
});

describe('plan périmé', () => {
  it('un plan analysé avant un changement du serveur est refusé (409 plan_modifie) et rien n’est créé', async () => {
    await openWrites();
    const plan = await analyze();
    env.fake.addChannel('791000000000000001', 'état-des-serveurs');
    const r = await applyPlan(deps(), ACTOR, true, {
      mode: plan.mode,
      optionalSlots: [],
      activate: true,
      planHash: plan.hash,
      idempotencyKey: key(),
      canAdvanced: true,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('plan_modifie');
  });
});

describe('compatibilité du retour en arrière', () => {
  it('l’ancienne signature à un argument refuse proprement et n’écrit rien', async () => {
    const rows = await db().$queryRaw<
      { r: { applied: boolean; reason?: string } }[]
    >`SELECT public."robrun_autopilot_autofix"('inconnu') AS r`;
    expect(rows[0]!.r).toEqual({ applied: false, reason: 'version_incompatible' });
  });
});
