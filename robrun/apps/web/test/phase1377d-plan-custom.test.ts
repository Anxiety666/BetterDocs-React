import { beforeEach, describe, expect, it } from 'vitest';
import {
  analyzeServer,
  applyPlan,
  estimateVolume,
  listAutomationConfigs,
  NO_CUSTOM,
  perDayOf,
  type AUTOPILOT_MODES,
  type CenterActor,
  type InstallPlan,
  type PlanCustomization,
} from '@robrun/core';
import { centerDeps } from '@/server/handlers/discord-center';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, setup, type Env } from './helpers';

/**
 * PHASE 13.7.7 (suite) — assistant de plan PERSONNALISABLE : exclure/ajouter des automatisations, renommer un salon, utiliser un salon existant,
 * regrouper dans un même salon, changer les fréquences, volume prévu et risques de spam. Faux Discord uniquement.
 * Règle testée avant tout : AUCUNE personnalisation ne peut exposer une donnée réservée dans un salon qui n'y est pas autorisé.
 */
const db = () => testPrisma();
let env: Env;
let seq = 0;
const idem = () => `autopilot-custom-${String(++seq).padStart(6, '0')}-abcdefghij`;
const R_STAFF = '780000000000000001';
const R_BOT = '780000000000000002';
const PUBLIC_CH = '790000000000000001';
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
const custom = (c: Partial<PlanCustomization>): PlanCustomization => ({ ...NO_CUSTOM, ...c });

async function analyze(
  mode: (typeof AUTOPILOT_MODES)[number],
  c: PlanCustomization = NO_CUSTOM,
  optionalSlots: string[] = [],
): Promise<InstallPlan> {
  const r = await analyzeServer(deps(), ACTOR, true, { mode, custom: c, optionalSlots });
  if (!r.ok) throw new Error(`analyse refusée : ${r.code} ${r.message}`);
  return r.plan;
}
const apply = (plan: InstallPlan, c: PlanCustomization, activate = true) =>
  applyPlan(deps(), ACTOR, true, {
    mode: plan.mode,
    optionalSlots: [],
    custom: c,
    activate,
    planHash: plan.hash,
    idempotencyKey: idem(),
    canAdvanced: true,
  });
const stateOf = (plan: InstallPlan, automationKey: string) => plan.automations.find((a) => a.key === automationKey)!;

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.addRole(R_STAFF, 'Etat-major', 30);
  await db().discordRole.create({ data: { id: R_STAFF, name: 'Etat-major', position: 30 } });
  await db().rolePermission.createMany({ data: PERMS.map((permission) => ({ roleId: R_STAFF, permission })) });
  env.fake.guildOwnerId = OWNER_ID;
  env.fake.addRole(R_BOT, 'El Zobbot', 10, {
    permissions: String((1n << 4n) | (1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n)),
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

describe('sélection des automatisations', () => {
  it('écarter une automatisation la sort du plan : rien n’est configuré pour elle', async () => {
    const base = await analyze('BALANCED');
    expect(stateOf(base, 'finance_weekly').state).toBe('ready');
    const plan = await analyze('BALANCED', custom({ exclude: ['finance_weekly'] }));
    expect(stateOf(plan, 'finance_weekly').state).toBe('excluded');
    expect(stateOf(plan, 'finance_weekly').reasons.join(' ')).toContain('Écartée par vos soins');
    const res = await apply(plan, custom({ exclude: ['finance_weekly'] }));
    expect(res.ok).toBe(true);
    const cfgs = await listAutomationConfigs(db());
    expect(cfgs.find((c) => c.key === 'finance_weekly')?.enabled ?? false).toBe(false);
  });

  it('ajouter une automatisation hors du mode choisi l’inclut sans inclure les autres', async () => {
    const base = await analyze('ESSENTIAL');
    expect(stateOf(base, 'leaderboard_weekly').state).toBe('excluded');
    const plan = await analyze('ESSENTIAL', custom({ include: ['leaderboard_weekly'] }));
    expect(stateOf(plan, 'leaderboard_weekly').state).toBe('ready');
    expect(stateOf(plan, 'leaderboard_monthly').state).toBe('excluded');
  });
});

describe('salons : renommer, réutiliser, regrouper', () => {
  it('renomme le salon à créer (nom normalisé) et le crée sous ce nom', async () => {
    const c = custom({ rename: { 'etat-serveurs': 'Serveurs du Jeu' } });
    const plan = await analyze('ESSENTIAL', c);
    const step = plan.slots.find((s) => s.slot === 'etat-serveurs')!;
    expect(step.action).toBe('create');
    expect(step.name).toBe('serveurs-du-jeu');
    const res = await apply(plan, c);
    expect(res.ok).toBe(true);
    expect([...env.fake.channels.values()].some((ch) => ch.name === 'serveurs-du-jeu')).toBe(true);
  });

  it('un nom invalide est ignoré et signalé', async () => {
    const plan = await analyze('ESSENTIAL', custom({ rename: { 'etat-serveurs': '!!!' } }));
    expect(plan.slots.find((s) => s.slot === 'etat-serveurs')!.name).toBe('état-des-serveurs');
    expect(plan.ignored.join(' ')).toContain('invalide');
  });

  it('un salon PUBLIC choisi pour un emplacement réservé est refusé : aucun envoi réservé n’y est configuré', async () => {
    env.fake.addChannel(PUBLIC_CH, 'general');
    const c = custom({ bind: { 'rapports-financiers': PUBLIC_CH } });
    const plan = await analyze('BALANCED', c);
    const step = plan.slots.find((s) => s.slot === 'rapports-financiers')!;
    expect(step.action).toBe('blocked');
    expect(step.reasons.join(' ')).toContain('que vous avez choisi ne convient pas');
    expect(stateOf(plan, 'finance_weekly').state).toBe('blocked');
    const res = await apply(plan, c);
    expect(res.ok).toBe(true);
    const cfgs = await listAutomationConfigs(db());
    expect(cfgs.filter((x) => x.channelId === PUBLIC_CH)).toEqual([]);
  });

  it('un salon public existant peut recevoir les automatisations publiques', async () => {
    env.fake.addChannel(PUBLIC_CH, 'general');
    const c = custom({ bind: { actualites: PUBLIC_CH } });
    const plan = await analyze('BALANCED', c);
    const step = plan.slots.find((s) => s.slot === 'actualites')!;
    expect(step.action).toBe('reuse');
    expect(step.channelId).toBe(PUBLIC_CH);
  });

  it('un salon inconnu est ignoré', async () => {
    const plan = await analyze('ESSENTIAL', custom({ bind: { 'etat-serveurs': '799999999999999999' } }));
    expect(plan.ignored.join(' ')).toContain('introuvable');
    expect(plan.slots.find((s) => s.slot === 'etat-serveurs')!.action).toBe('create');
  });

  it('regrouper une automatisation réservée dans un autre salon réservé fonctionne', async () => {
    const c = custom({ group: { leaderboard_weekly: 'bilans-hebdomadaires' } });
    const plan = await analyze('COMPLETE', c);
    expect(stateOf(plan, 'leaderboard_weekly').slot).toBe('bilans-hebdomadaires');
    expect(plan.slots.find((s) => s.slot === 'bilans-hebdomadaires')!.automations).toContain('leaderboard_weekly');
    expect(plan.slots.find((s) => s.slot === 'classements')!.automations).not.toContain('leaderboard_weekly');
  });

  it('regrouper une automatisation RÉSERVÉE dans un emplacement PUBLIC est refusé (jamais d’élargissement du public)', async () => {
    const c = custom({ group: { finance_weekly: 'actualites' } });
    const plan = await analyze('BALANCED', c);
    expect(stateOf(plan, 'finance_weekly').slot).toBe('rapports-financiers');
    expect(plan.ignored.join(' ')).toContain('élargirait l’accès');
  });

  it('regrouper une automatisation PUBLIQUE dans un salon réservé est permis (plus restrictif)', async () => {
    const c = custom({ group: { game_news: 'bilans-hebdomadaires' } });
    const plan = await analyze('BALANCED', c);
    expect(stateOf(plan, 'game_news').slot).toBe('bilans-hebdomadaires');
  });
});

describe('fréquences, volume et spam', () => {
  it('une fréquence personnalisée valide est conservée jusqu’à l’application', async () => {
    const c = custom({ params: { finance_weekly: { weekday: 6, time: '20:30' } } });
    const plan = await analyze('BALANCED', c);
    expect(stateOf(plan, 'finance_weekly').params).toMatchObject({ weekday: 6, time: '20:30' });
    const res = await apply(plan, c, false);
    expect(res.ok).toBe(true);
    const saved = (await listAutomationConfigs(db())).find((x) => x.key === 'finance_weekly');
    expect(saved?.params).toMatchObject({ weekday: 6, time: '20:30' });
    expect(saved?.enabled).toBe(false);
  });

  it('une fréquence invalide est ignorée et signalée', async () => {
    const plan = await analyze('BALANCED', custom({ params: { finance_weekly: { weekday: 99 } } }));
    expect(plan.ignored.join(' ')).toContain('invalide');
    expect(stateOf(plan, 'finance_weekly').params).not.toMatchObject({ weekday: 99 });
  });

  it('le volume prévu est calculé par salon et le mode Complet signale un risque de spam si besoin', async () => {
    const plan = await analyze('COMPLETE');
    expect(plan.volume.perChannel.length).toBeGreaterThan(0);
    expect(plan.volume.totalScheduledPerDay).toBeGreaterThanOrEqual(0);
    const total = plan.volume.perChannel.reduce((t, c) => t + c.scheduledPerDay, 0);
    expect(Math.round(total * 100) / 100).toBe(plan.volume.totalScheduledPerDay);
  });

  it('estimation pure : un salon saturé est signalé', () => {
    expect(perDayOf('daily', {})).toBe(1);
    expect(perDayOf('interval', { everyMinutes: 60 })).toBe(24);
    const slot = (name: string) => ({ slot: name, name }) as never;
    const auto = (key: string, slotId: string, perDay: number, kind: 'scheduled' | 'max') =>
      ({ key, slot: slotId, state: 'ready', perDay, perDayKind: kind }) as never;
    const v = estimateVolume(
      [slot('a')],
      [
        auto('x1', 'a', 1, 'scheduled'),
        auto('x2', 'a', 1, 'scheduled'),
        auto('x3', 'a', 1, 'scheduled'),
        auto('x4', 'a', 1, 'scheduled'),
        auto('x5', 'a', 24, 'max'),
      ],
    );
    expect(v.perChannel[0]!.risk).not.toBe('ok');
    expect(v.warnings.length).toBeGreaterThan(0);
  });
});

describe('cohérence du plan personnalisé', () => {
  it('l’empreinte change avec la personnalisation : un plan périmé est refusé (409 plan_modifie)', async () => {
    const plan = await analyze('BALANCED');
    const other = custom({ exclude: ['finance_weekly'] });
    const res = await apply(plan, other);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe('plan_modifie');
  });

  it('une seconde application identique ne crée aucun doublon', async () => {
    const c = custom({ rename: { 'etat-serveurs': 'serveurs-du-jeu' } });
    const first = await analyze('ESSENTIAL', c);
    expect((await apply(first, c)).ok).toBe(true);
    const count = [...env.fake.channels.values()].length;
    const second = await analyze('ESSENTIAL', c);
    expect((await apply(second, c)).ok).toBe(true);
    expect([...env.fake.channels.values()].length).toBe(count);
  });
});
