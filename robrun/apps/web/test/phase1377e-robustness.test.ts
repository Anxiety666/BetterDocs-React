import { beforeEach, describe, expect, it } from 'vitest';
import {
  analyzeServer,
  applyPlan,
  listAutomationConfigs,
  SLOTS,
  type AUTOPILOT_MODES,
  type CenterActor,
  type CenterDeps,
  type InstallPlan,
} from '@robrun/core';
import { centerDeps } from '@/server/handlers/discord-center';
import { testPrisma } from '../../../test-support/db';
import { GUILD_ID, OWNER_ID, setup, type Env } from './helpers';

/**
 * PHASE 13.7.7 (suite) — ROBUSTESSE de l'installation SMART AUTOPILOT, contre le faux Discord : installation interrompue en cours de création,
 * seconde installation, deux installations simultanées, panne Discord, perte de droits du bot, plan périmé, confidentialité.
 * Jamais une validation Discord réelle.
 */
const db = () => testPrisma();
let env: Env;
let seq = 0;
const idem = () => `autopilot-robust-${String(++seq).padStart(6, '0')}-abcdefghij`;
const R_STAFF = '780000000000000001';
const R_BOT = '780000000000000002';
const ACTOR: CenterActor = { userId: 'user-owner', discordId: OWNER_ID, username: 'fondateur', ip: null };
const deps = () => centerDeps(env.deps);
const PERMS = [
  'contributions.history.view',
  'treasury.history.view',
  'members.details.view',
  'events.view',
  'events.update',
  'events.respond',
  'intel.view',
  'intel.manage',
  'bot.status.view',
  'settings.view',
  'profile.view',
  'discord.tickets.view',
  'discord.recruitment.view',
];
const BOT_PERMS = (1n << 4n) | (1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n);

async function analyze(mode: (typeof AUTOPILOT_MODES)[number] = 'BALANCED', d: CenterDeps = deps()): Promise<InstallPlan> {
  const r = await analyzeServer(d, ACTOR, true, { mode });
  if (!r.ok) throw new Error(`analyse refusée : ${r.code}`);
  return r.plan;
}
const apply = (plan: InstallPlan, d: CenterDeps = deps(), activate = true) =>
  applyPlan(d, ACTOR, true, {
    mode: plan.mode,
    optionalSlots: [],
    activate,
    planHash: plan.hash,
    idempotencyKey: idem(),
    canAdvanced: true,
  });
const textChannels = () => [...env.fake.channels.values()].filter((c) => c.type === 0 || c.type === 5);
const names = () => textChannels().map((c) => c.name);

/** Discord qui « tombe » après `limit` créations de salons (coupure réseau en pleine installation). */
function flakyDeps(limit: number): CenterDeps {
  const base = deps();
  let created = 0;
  const discord = new Proxy(base.discord, {
    get(target, prop) {
      if (prop === 'createChannel')
        return async (...args: Parameters<typeof target.createChannel>) => {
          created += 1;
          if (created > limit) throw new TypeError('fetch failed');
          return target.createChannel(...args);
        };
      const value: unknown = Reflect.get(target, prop);
      return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
    },
  });
  return { ...base, discord };
}

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.addRole(R_STAFF, 'Etat-major', 30);
  await db().discordRole.create({ data: { id: R_STAFF, name: 'Etat-major', position: 30 } });
  await db().rolePermission.createMany({ data: PERMS.map((permission) => ({ roleId: R_STAFF, permission })) });
  env.fake.guildOwnerId = OWNER_ID;
  env.fake.addRole(R_BOT, 'El Zobbot', 10, {
    permissions: String(BOT_PERMS),
    managed: true,
    tags: { bot_id: '990000000000000001' },
  });
  env.fake.botRoles = [R_BOT];
  await db().managerSettings.upsert({
    where: { id: 'manager' },
    update: { writeEnabled: true },
    create: { id: 'manager', writeEnabled: true },
  });
});

describe('installation interrompue en cours de création', () => {
  it('la reprise termine le travail sans aucun doublon de salon ni de catégorie', async () => {
    const plan = await analyze('BALANCED');
    const wanted = plan.slots.filter((s) => s.action === 'create').length;
    expect(wanted).toBeGreaterThan(4);
    const partial = await apply(plan, flakyDeps(3));
    expect(partial.ok).toBe(true);
    const after = textChannels().length;
    expect(after).toBeLessThan(wanted);
    // Les salons non créés sont rapportés comme échecs : rien n'est faussement annoncé comme fait.
    if (partial.ok) expect(partial.report.channels.some((c) => !c.ok)).toBe(true);

    const second = await analyze('BALANCED');
    const resumed = await apply(second);
    expect(resumed.ok).toBe(true);
    const all = names();
    expect(new Set(all).size).toBe(all.length);
    const cats = [...env.fake.channels.values()].filter((c) => c.type === 4).map((c) => c.name);
    expect(new Set(cats).size).toBe(cats.length);
    // Chaque emplacement prévu existe maintenant.
    const bound = (await db().autopilotSettings.findUnique({ where: { id: 'autopilot' } }))?.slotChannels as Record<string, string>;
    for (const s of plan.slots.filter((x) => x.action === 'create')) expect(bound[s.slot], s.slot).toBeTruthy();
  });

  it('une automatisation dont le salon n’a pas pu être créé n’est jamais activée', async () => {
    const plan = await analyze('BALANCED');
    await apply(plan, flakyDeps(2));
    const enabled = (await listAutomationConfigs(db())).filter((c) => c.enabled);
    for (const c of enabled) expect(env.fake.channels.has(c.channelId ?? ''), c.key).toBe(true);
  });
});

describe('installations répétées et simultanées', () => {
  it('deux installations lancées en même temps ne créent aucun doublon', async () => {
    const plan = await analyze('BALANCED');
    const [a, b] = await Promise.all([apply(plan), apply(plan)]);
    expect(a.ok || b.ok).toBe(true);
    const all = names();
    expect(new Set(all).size, `doublons : ${all.join(', ')}`).toBe(all.length);
    const again = await analyze('BALANCED');
    expect(again.slots.filter((s) => s.action === 'create')).toEqual([]);
  });

  it('une installation identique rejouée ne change rien', async () => {
    const first = await analyze('ESSENTIAL');
    expect((await apply(first)).ok).toBe(true);
    const count = env.fake.channels.size;
    const second = await analyze('ESSENTIAL');
    expect(second.totals.createChannels).toBe(0);
    expect((await apply(second)).ok).toBe(true);
    expect(env.fake.channels.size).toBe(count);
  });
});

describe('panne et perte de droits', () => {
  it('Discord injoignable : l’analyse et l’application échouent proprement, rien n’est écrit', async () => {
    const plan = await analyze('BALANCED');
    env.fake.down = true;
    const r = await analyzeServer(deps(), ACTOR, true, { mode: 'BALANCED' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(503);
    const w = await apply(plan);
    expect(w.ok).toBe(false);
    env.fake.down = false;
    expect(textChannels()).toHaveLength(0);
    expect((await listAutomationConfigs(db())).filter((c) => c.enabled)).toHaveLength(0);
  });

  it('le bot perd « Gérer les salons » après l’aperçu : l’application refuse de créer', async () => {
    const plan = await analyze('BALANCED');
    env.fake.addRole(R_BOT, 'El Zobbot', 10, {
      permissions: String(BOT_PERMS & ~(1n << 4n)),
      managed: true,
      tags: { bot_id: '990000000000000001' },
    });
    const r = await apply(plan);
    expect(r.ok).toBe(false);
    expect(textChannels()).toHaveLength(0);
  });

  it('un plan périmé (un salon ajouté entre l’aperçu et l’application) est refusé', async () => {
    const plan = await analyze('BALANCED');
    env.fake.addChannel('791000000000000001', 'état-des-serveurs');
    const r = await apply(plan);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('plan_modifie');
  });
});

describe('confidentialité après une installation complète', () => {
  it('aucun salon réservé n’est lisible par @everyone et aucune automatisation réservée ne vise un salon ouvert', async () => {
    const plan = await analyze('COMPLETE');
    const r = await apply(plan);
    expect(r.ok).toBe(true);
    const bySlot = (await db().autopilotSettings.findUnique({ where: { id: 'autopilot' } }))?.slotChannels as Record<string, string>;
    const everyoneId = GUILD_ID;
    for (const slot of SLOTS.filter((s) => s.access === 'perms')) {
      const id = bySlot[slot.id];
      if (!id) continue;
      const ch = env.fake.channels.get(id);
      const deny = ch?.overwrites.find((o) => o.id === everyoneId);
      expect(BigInt(deny?.deny ?? '0') & (1n << 10n), `${slot.id} lisible par tous`).toBe(1n << 10n);
    }
    const cfgs = await listAutomationConfigs(db());
    const open = new Set(
      SLOTS.filter((s) => s.access === 'public')
        .map((s) => bySlot[s.id])
        .filter(Boolean),
    );
    for (const slot of SLOTS.filter((s) => s.access === 'perms'))
      for (const automation of slot.automations) {
        const c = cfgs.find((x) => x.key === automation);
        if (c?.channelId) expect(open.has(c.channelId), `${automation} vise un salon ouvert`).toBe(false);
      }
  });
});
