import { beforeEach, describe, expect, it } from 'vitest';
import {
  type AUTOPILOT_MODES,
  analyzeServer,
  applyPlan,
  monitorOnce,
  saveAutopilotSettings,
  type CenterActor,
  type InstallPlan,
} from '@robrun/core';
import { centerDeps } from '@/server/handlers/discord-center';
import { botPrisma, testPrisma } from '../../../test-support/db';
import { OWNER_ID, setup, type Env } from './helpers';

/**
 * PHASE 13.7.7 (surveillance) — la surveillance permanente s'exécute avec le VRAI rôle PostgreSQL `robrun_bot` (quand TEST_BOT_DATABASE_URL est défini) :
 * le bot n'écrit jamais la configuration, ne peut ni appliquer ni écarter un constat lui-même, et ne corrige que par la fonction SQL bornée.
 */
const db = () => testPrisma();
let env: Env;
let seq = 0;
const key = () => `autopilot-${String(++seq).padStart(6, '0')}-abcdefghij`;
const R_STAFF = '780000000000000001';
const R_BOT = '780000000000000002';
const ACTOR: CenterActor = { userId: 'user-owner', discordId: OWNER_ID, username: 'fondateur', ip: null };
const deps = () => centerDeps(env.deps);

async function staffRole(perms: string[]) {
  env.fake.addRole(R_STAFF, 'Etat-major', 30);
  await db().discordRole.create({ data: { id: R_STAFF, name: 'Etat-major', position: 30 } });
  await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: R_STAFF, permission })) });
}
const ALL_PERMS = [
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
async function openWrites() {
  await db().managerSettings.upsert({
    where: { id: 'manager' },
    update: { writeEnabled: true },
    create: { id: 'manager', writeEnabled: true },
  });
}
const analyze = async (mode: (typeof AUTOPILOT_MODES)[number] = 'BALANCED', optionalSlots: string[] = []): Promise<InstallPlan> => {
  const r = await analyzeServer(deps(), ACTOR, true, { mode, optionalSlots });
  if (!r.ok) throw new Error(`analyse refusée : ${r.code} ${r.message}`);
  return r.plan;
};
const apply = (plan: InstallPlan, extra: { activate?: boolean; canAdvanced?: boolean } = {}) =>
  applyPlan(deps(), ACTOR, true, {
    mode: plan.mode,
    optionalSlots: [],
    activate: extra.activate ?? true,
    planHash: plan.hash,
    idempotencyKey: key(),
    canAdvanced: extra.canAdvanced ?? true,
  });

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  await staffRole(ALL_PERMS);
  await db().user.create({ data: { id: 'user-owner', discordId: OWNER_ID, username: 'fondateur', roleIds: [], inGuild: true } });
  // Le propriétaire du serveur détient tous les droits ; le bot a « Gérer les salons » et peut publier (jamais Administrateur).
  env.fake.guildOwnerId = OWNER_ID;
  env.fake.addRole(R_BOT, 'El Zobbot', 10, {
    permissions: String((1n << 4n) | (1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n)),
    managed: true,
    tags: { bot_id: '990000000000000001' },
  });
  env.fake.botRoles = [R_BOT];
});

const usingBotRole = Boolean(process.env.TEST_BOT_DATABASE_URL);
const botDeps = () => ({ ...deps(), prisma: botPrisma(), ownerDiscordIds: [OWNER_ID] });
const bot = () => botPrisma();
const denied = async (sql: string) => {
  let message = '';
  try {
    await bot().$executeRawUnsafe(sql);
  } catch (e) {
    message = String(e);
  }
  return /permission denied|violates check|digne|denied/i.test(message);
};

async function brokenInstall() {
  await openWrites();
  const r = await apply(await analyze('ESSENTIAL'));
  expect(r.ok).toBe(true);
  const victim = (r.ok ? r.report : null)!.channels.find((c) => c.slot === 'etat-bot')!;
  env.fake.channels.delete(victim.id!);
}

describe('surveillance du bot sous ses droits PostgreSQL limités', () => {
  it('constate, prépare puis corrige (niveau contrôlé) avec le rôle du bot, sans aucun droit d’écriture sur la configuration', async () => {
    await brokenInstall();
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'CONTROLLED', autoKinds: ['disable'] });
    const w = await monitorOnce(botDeps(), { force: true });
    expect(w.issues).toBeGreaterThan(0);
    expect(w.autoApplied).toBeGreaterThan(0);
    const cfg = await db().automationConfig.findUniqueOrThrow({ where: { key: 'tech_bot' } });
    expect(cfg.enabled).toBe(false);
    expect(cfg.updatedBy).toBe('autopilot');
    expect(await db().autopilotDecision.count({ where: { kind: 'autofix', auto: true } })).toBeGreaterThan(0);
  });

  it('niveau « Assistance » : le bot prépare mais ne modifie rien', async () => {
    await brokenInstall();
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'ASSIST', autoKinds: ['disable'] });
    const before = await db().automationConfig.count({ where: { enabled: true } });
    const w = await monitorOnce(botDeps(), { force: true });
    expect(w.prepared).toBeGreaterThan(0);
    expect(w.autoApplied).toBe(0);
    expect(await db().automationConfig.count({ where: { enabled: true } })).toBe(before);
  });

  it.runIf(usingBotRole)('le rôle du bot ne peut écrire ni la configuration, ni les réglages, ni s’attribuer une décision', async () => {
    await brokenInstall();
    await monitorOnce(botDeps(), { force: true });
    expect(await denied(`UPDATE "AutomationConfig" SET "enabled" = false`)).toBe(true);
    expect(await denied(`UPDATE "AutomationConfig" SET "channelId" = '123456789012345678'`)).toBe(true);
    expect(await denied(`UPDATE "AutopilotSettings" SET "autonomy" = 'CONTROLLED'`)).toBe(true);
    expect(await denied(`UPDATE "AutopilotSettings" SET "emergencyStop" = false`)).toBe(true);
    expect(await denied(`UPDATE "AutopilotSettings" SET "maxAutoPerHour" = 20`)).toBe(true);
    expect(await denied(`UPDATE "AutopilotSettings" SET "autoKinds" = ARRAY['disable']`)).toBe(true);
    expect(await denied(`DELETE FROM "AutopilotFinding"`)).toBe(true);
    expect(await denied(`UPDATE "AutopilotFinding" SET "status" = 'APPLIED'`)).toBe(true);
    expect(await denied(`UPDATE "AutopilotFinding" SET "status" = 'DISMISSED'`)).toBe(true);
    expect(await denied(`UPDATE "AutopilotFinding" SET "appliedAt" = now()`)).toBe(true);
    expect(await denied(`UPDATE "AutopilotDecision" SET "summary" = 'x'`)).toBe(true);
    expect(
      await denied(
        `INSERT INTO "AutopilotFinding" ("id","dedupeKey","code","severity","message","status","appliedAt") VALUES ('x','x','x','info','x','APPLIED', now())`,
      ),
    ).toBe(true);
    // Elle peut seulement battre son propre signal de surveillance.
    await bot().$executeRawUnsafe(`UPDATE "AutopilotSettings" SET "lastWatchAt" = now()`);
  });

  it.runIf(usingBotRole)(
    'le bot ne peut pas exécuter la correction hors des conditions (niveau, interrupteur, type, plafond)',
    async () => {
      await brokenInstall();
      await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'ASSIST', autoKinds: ['disable'] });
      await monitorOnce(botDeps(), { force: true });
      const f = await db().autopilotFinding.findFirstOrThrow({
        where: { status: 'PREPARED', automationKey: 'tech_bot', proposal: { path: ['kind'], equals: 'disable' } },
      });
      const call = async () => {
        const rows = await bot().$queryRaw<
          { r: { applied: boolean; reason?: string } }[]
        >`SELECT public."robrun_autopilot_autofix"(${f.id}, ARRAY[${OWNER_ID}]::text[]) AS r`;
        return rows[0]!.r;
      };
      expect(await call()).toMatchObject({ applied: false, reason: 'niveau_insuffisant' });
      await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'CONTROLLED', emergencyStop: true });
      expect(await call()).toMatchObject({ applied: false, reason: 'arret_urgence' });
      await saveAutopilotSettings(deps(), ACTOR, { emergencyStop: false, autoKinds: [] });
      expect(await call()).toMatchObject({ applied: false, reason: 'correction_non_autorisee' });
      await saveAutopilotSettings(deps(), ACTOR, { autoKinds: ['disable'], maxAutoPerHour: 0 });
      expect(await call()).toMatchObject({ applied: false, reason: 'limite_atteinte' });
      expect((await db().automationConfig.findUniqueOrThrow({ where: { key: 'tech_bot' } })).enabled).toBe(true);
      await saveAutopilotSettings(deps(), ACTOR, { maxAutoPerHour: 3 });
      expect((await call()).applied).toBe(true);
      expect((await call()).applied).toBe(false);
    },
  );

  it.runIf(usingBotRole)('deux corrections simultanées ne dépassent jamais le plafond horaire (verrou advisory)', async () => {
    await brokenInstall();
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'ASSIST', autoKinds: ['disable'] });
    await monitorOnce(botDeps(), { force: true });
    const findings = await db().autopilotFinding.findMany({
      where: { status: 'PREPARED', automationKey: { not: null }, proposal: { path: ['kind'], equals: 'disable' } },
      take: 4,
    });
    expect(findings.length).toBeGreaterThanOrEqual(2);
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'CONTROLLED', autoKinds: ['disable'], maxAutoPerHour: 1, maxAutoPerDay: 5 });
    const results = await Promise.all(
      findings.map(async (f) => {
        const rows = await bot().$queryRaw<
          { r: { applied: boolean } }[]
        >`SELECT public."robrun_autopilot_autofix"(${f.id}, ARRAY[${OWNER_ID}]::text[]) AS r`;
        return rows[0]!.r.applied;
      }),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
  });
});
