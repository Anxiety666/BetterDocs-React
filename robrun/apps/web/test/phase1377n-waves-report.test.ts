import { beforeEach, describe, expect, it } from 'vitest';
import {
  analyzeServer,
  applyPlan,
  AUTOMATIONS,
  AUTOMATION_GROUP_ICON,
  AUTOMATION_PLAN,
  getDeferredAutomations,
  getOperationsReport,
  INSTALL_WAVES,
  listAutomationConfigs,
  reportToText,
  summarizeWaves,
  waveOfAutomation,
  type CenterActor,
  type InstallPlan,
} from '@robrun/core';
import { centerDeps } from '@/server/handlers/discord-center';
import manifest from '../src/lib/game-icons.manifest.json';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, setup, type Env } from './helpers';

/**
 * PHASE 13.7.7 (mise en service) — installation PROGRESSIVE par vagues, qualité des 39 automatisations (aperçu, configuration
 * recommandée, illustration) et rapport de fonctionnement après installation. Faux Discord uniquement.
 */
const db = () => testPrisma();
let env: Env;
const R_BOT = '780000000000000002';
const R_STAFF = '780000000000000001';
const PERMS = [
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
const ACTOR: CenterActor = { userId: 'user-owner', discordId: OWNER_ID, username: 'fondateur', ip: null };
const deps = () => centerDeps(env.deps);

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  await db().user.create({ data: { id: 'user-owner', discordId: OWNER_ID, username: 'fondateur', roleIds: [], inGuild: true } });
  env.fake.guildOwnerId = OWNER_ID;
  env.fake.addRole(R_STAFF, 'Etat-major', 30);
  await db().discordRole.create({ data: { id: R_STAFF, name: 'Etat-major', position: 30 } });
  await db().rolePermission.createMany({ data: PERMS.map((permission) => ({ roleId: R_STAFF, permission })) });
  env.fake.addRole(R_BOT, 'El Zobbot', 10, {
    permissions: String((1n << 4n) | (1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n)),
    managed: true,
    tags: { bot_id: '990000000000000001' },
  });
  env.fake.botRoles = [R_BOT];
  env.fake.addChannel('791000000000000010', 'général');
  await db().managerSettings.upsert({
    where: { id: 'manager' },
    update: { writeEnabled: true },
    create: { id: 'manager', writeEnabled: true },
  });
});

async function plan(mode: 'ESSENTIAL' | 'BALANCED' | 'COMPLETE' = 'COMPLETE'): Promise<InstallPlan> {
  const r = await analyzeServer(deps(), ACTOR, true, { mode });
  expect(r.ok).toBe(true);
  return r.ok ? r.plan : (undefined as never);
}
const install = async (p: InstallPlan, waves: Parameters<typeof applyPlan>[3]['waves'], key: string) =>
  applyPlan(deps(), ACTOR, true, {
    mode: p.mode,
    optionalSlots: [],
    activate: true,
    waves,
    planHash: p.hash,
    idempotencyKey: key,
    canAdvanced: true,
  });
const enabledKeys = async () => (await listAutomationConfigs(db())).filter((c) => c.enabled).map((c) => c.key);

describe('installation progressive par vagues', () => {
  it('chaque automatisation du catalogue appartient à une vague connue', () => {
    const ids = new Set(INSTALL_WAVES.map((w) => w.id));
    const orphans = AUTOMATIONS.filter((a) => {
      const w = waveOfAutomation(a.key);
      return w !== null && !ids.has(w);
    });
    expect(orphans).toEqual([]);
    expect(INSTALL_WAVES.map((w) => w.order)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('le résumé des vagues annonce le volume de chaque étape sans rien écrire', async () => {
    const p = await plan();
    const before = await enabledKeys();
    const waves = summarizeWaves(p);
    expect(waves.length).toBeGreaterThan(2);
    for (const w of waves) {
      expect(w.observeHours).toBeGreaterThanOrEqual(24);
      expect(w.scheduledPerDay).toBeGreaterThanOrEqual(0);
    }
    expect(await enabledKeys()).toEqual(before);
  });

  it('seule la vague demandée est activée ; les autres sont enregistrées désactivées ; la vague suivante s’ajoute sans doublon', async () => {
    const p = await plan();
    const first = INSTALL_WAVES.find((w) => summarizeWaves(p).some((s) => s.id === w.id && s.ready.length > 0))!;
    const ready = summarizeWaves(p).find((s) => s.id === first.id)!.ready;
    expect(ready.length).toBeGreaterThan(0);

    const a = await install(p, [first.id], 'progressif-vague-un-000000000001');
    expect(a.ok).toBe(true);
    const on1 = await enabledKeys();
    expect(on1.length).toBeGreaterThan(0);
    for (const k of on1) expect(waveOfAutomation(k)).toBe(first.id);
    // Les automatisations des autres vagues ont bien été configurées (salon enregistré), mais restent désactivées.
    const configs = await listAutomationConfigs(db());
    const configuredElsewhere = configs.filter((c) => c.channelId && waveOfAutomation(c.key) !== first.id);
    expect(configuredElsewhere.length).toBeGreaterThan(0);
    expect(configuredElsewhere.every((c) => !c.enabled)).toBe(true);

    const channelsAfterFirst = env.fake.channels.size;
    const second = summarizeWaves(await plan(), { deferred: await getDeferredAutomations(db()) }).find(
      (s) => s.id !== first.id && s.deferred.length > 0,
    )!;
    const p2 = await plan();
    const b = await install(p2, [first.id, second.id], 'progressif-vague-deux-000000000002');
    expect(b.ok).toBe(true);
    const on2 = await enabledKeys();
    expect(on2.length).toBeGreaterThan(on1.length);
    for (const k of on2) expect([first.id, second.id]).toContain(waveOfAutomation(k));
    // Aucune création de salon en double à la seconde étape.
    expect(env.fake.channels.size).toBe(channelsAfterFirst);
  });

  it('sans vague précisée, le comportement historique est conservé (toutes les automatisations prêtes sont activées)', async () => {
    const p = await plan('ESSENTIAL');
    const a = await install(p, undefined, 'progressif-historique-00000000003');
    expect(a.ok).toBe(true);
    const on = await enabledKeys();
    const ready = p.automations.filter((x) => x.state === 'ready').map((x) => x.key);
    expect(on.length).toBeGreaterThan(0);
    for (const k of on) expect(ready).toContain(k);
  });
});

describe('qualité des 39 automatisations', () => {
  it('chacune a un aperçu soigné, une configuration recommandée et une illustration', async () => {
    const p = await plan();
    expect(p.automations).toHaveLength(39);
    const available = new Set<string>(manifest.available);
    for (const a of p.automations) {
      // Aperçu : titre, corps ou champs, sans mention collective ni texte technique brut.
      expect(a.preview, `${a.key} sans aperçu`).not.toBeNull();
      const pv = a.preview!;
      expect(pv.title.trim().length, `${a.key} titre`).toBeGreaterThanOrEqual(3);
      expect(pv.description.length + pv.fields.length, `${a.key} aperçu vide`).toBeGreaterThan(0);
      const txt = [pv.title, pv.description, ...pv.fields.flatMap((f) => [f.name, f.value])].join('\n');
      expect(txt, `${a.key} contient un texte technique`).not.toMatch(/undefined|\[object|NaN|\{\{|\}\}/);
      expect(txt, `${a.key} mention collective`).not.toMatch(/@everyone|@here|<@&/);
      // Configuration recommandée.
      expect(AUTOMATION_PLAN[a.key], `${a.key} sans entrée de plan`).toBeDefined();
      expect(a.why.length, `${a.key} pourquoi`).toBeGreaterThan(10);
      expect(a.frequency.length).toBeGreaterThan(0);
      expect(a.schedule.length).toBeGreaterThan(0);
      expect(a.mention.length).toBeGreaterThan(0);
      expect(a.antiSpam.length).toBeGreaterThan(0);
      expect(a.confidentiality.length).toBeGreaterThan(0);
    }
    // Illustration : une icône de groupe au manifeste pour chaque groupe d'automatisations.
    for (const def of AUTOMATIONS) {
      const icon = AUTOMATION_GROUP_ICON[def.group];
      expect(icon, `${def.key} : groupe ${def.group} sans icône`).toBeDefined();
      expect(
        available.has(icon) || icon.startsWith('univers-') || icon.startsWith('cc-') || icon.startsWith('notif-'),
        `${icon} introuvable`,
      ).toBe(true);
    }
  });
});

describe('rapport de fonctionnement après installation', () => {
  it('sans automatisation active, il le dit et propose la première vague', async () => {
    const r = await getOperationsReport(deps());
    expect(r.active).toBe(0);
    expect(r.nextSteps.join(' ')).toMatch(/première vague/);
  });

  it('distingue publication, attente et échec ; les erreurs sont des codes ; aucun identifiant ni jeton dans le texte', async () => {
    const p = await plan();
    const first = summarizeWaves(p).find((s) => s.ready.length >= 1)!;
    expect((await install(p, [first.id], 'rapport-installation-000000000004')).ok).toBe(true);
    const keys = await enabledKeys();
    expect(keys.length).toBeGreaterThan(0);

    // Avant toute publication : « en attente », verdict prudent.
    let r = await getOperationsReport(deps());
    expect(r.active).toBe(keys.length);
    expect(r.waiting).toBe(keys.length);
    expect(r.verdict).toBe('attention');

    // Une publication réussie.
    const now = new Date();
    await db().automationRun.create({
      data: { automationKey: keys[0]!, runKey: 'rk-ok-1', kind: 'SCHEDULED', scheduledFor: now, nonce: 'n-ok-1' },
    });
    await db().automationRun.update({
      where: { runKey: 'rk-ok-1' },
      data: { status: 'SENT', sentAt: now, messageId: '800000000000000001' },
    });
    r = await getOperationsReport(deps());
    expect(r.automations.find((x) => x.key === keys[0])!.state).toBe('published');
    expect(r.automations.find((x) => x.key === keys[0])!.firstSentAt).not.toBeNull();

    // Un échec ouvert sur une autre automatisation (ou la même, plus tard) : verdict « problème ».
    const failKey = keys[1] ?? keys[0]!;
    await db().automationRun.create({
      data: { automationKey: failKey, runKey: 'rk-ko-1', kind: 'SCHEDULED', scheduledFor: new Date(now.getTime() + 1000), nonce: 'n-ko-1' },
    });
    await db().automationRun.update({ where: { runKey: 'rk-ko-1' }, data: { status: 'FAILED', lastError: 'discord_403_50013' } });
    r = await getOperationsReport(deps());
    expect(r.verdict).toBe('probleme');
    expect(r.errors).toEqual(expect.arrayContaining([{ key: failKey, code: 'discord_403_50013', count: 1 }]));
    expect(r.nextSteps.join(' ')).toMatch(/échec/);

    const text = reportToText(r);
    expect(text).toContain('PROBLÈME');
    expect(text).toContain('discord_403_50013');
    expect(text).not.toMatch(/\d{17,20}/); // aucun identifiant Discord (message, salon, membre)
    expect(text).not.toMatch(/token|secret|mot de passe/i);
  });
});
