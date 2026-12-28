import { beforeEach, describe, expect, it } from 'vitest';
import {
  AUTOMATIONS,
  type AUTOPILOT_MODES,
  AUTOMATION_PLAN,
  NEEDS_DECISION,
  SLOTS,
  analyzeServer,
  applyPlan,
  detectAutopilotIssues,
  getAutopilotSettings,
  listAutomationConfigs,
  listSnapshots,
  normalizeParams,
  presetPatch,
  recommendedStyle,
  restoreSnapshot,
  runMaintenance,
  saveAutopilotSettings,
  suspendAll,
  unplannedAutomations,
  type CenterActor,
  type InstallPlan,
} from '@robrun/core';
import { centerDeps } from '@/server/handlers/discord-center';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, setup, type Env } from './helpers';

/**
 * PHASE 13.7.7 — SMART AUTOPILOT : plan d'installation, création de salons, association des automatisations, idempotence d'une seconde
 * installation, sauvegarde/restauration/suspension et maintenance — contre le FAUX Discord (jamais une validation Discord réelle).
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
const textChannels = () => [...env.fake.channels.values()].filter((c) => c.type === 0 || c.type === 5);

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  await staffRole(ALL_PERMS);
  // Le propriétaire du serveur détient tous les droits ; le bot a « Gérer les salons » et peut publier (jamais Administrateur).
  env.fake.guildOwnerId = OWNER_ID;
  env.fake.addRole(R_BOT, 'El Zobbot', 10, {
    permissions: String((1n << 4n) | (1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n)),
    managed: true,
    tags: { bot_id: '990000000000000001' },
  });
  env.fake.botRoles = [R_BOT];
});

describe('plan directeur : complétude et réglages recommandés', () => {
  it('chaque automatisation du catalogue est planifiée, et ses réglages recommandés sont valides', () => {
    expect(unplannedAutomations()).toEqual([]);
    for (const def of AUTOMATIONS) {
      expect(AUTOMATION_PLAN[def.key], def.key).toBeDefined();
      const patch = presetPatch(def.key, recommendedStyle(def));
      expect(patch, def.key).not.toBeNull();
      expect(normalizeParams(def, patch!.params).ok, `${def.key} : réglages recommandés invalides`).toBe(true);
    }
  });

  it('chaque automatisation a un emplacement, ou exige une décision explicite (rappels nominatifs)', () => {
    for (const def of AUTOMATIONS) {
      const inSlot = SLOTS.some((s) => s.automations.includes(def.key));
      expect(inSlot || NEEDS_DECISION[def.key] !== undefined, def.key).toBe(true);
    }
    // Aucun emplacement ne mélange des données publiques et réservées.
    for (const s of SLOTS) {
      const defs = s.automations.map((k) => AUTOMATIONS.find((a) => a.key === k)!);
      if (s.access === 'public')
        expect(
          defs.every((d) => d.audience.public === true),
          s.id,
        ).toBe(true);
    }
  });

  it('les trois modes sont emboîtés (Essentiel ⊂ Équilibré ⊂ Complet)', async () => {
    const ready = async (m: (typeof AUTOPILOT_MODES)[number]) =>
      (await analyze(m)).automations.filter((a) => a.state === 'ready').map((a) => a.key);
    const [e, b, c] = [await ready('ESSENTIAL'), await ready('BALANCED'), await ready('COMPLETE')];
    expect(e.length).toBeGreaterThan(0);
    expect(e.every((k) => b.includes(k))).toBe(true);
    expect(b.every((k) => c.includes(k))).toBe(true);
    expect(c.length).toBeGreaterThan(b.length);
    expect(b.length).toBeGreaterThan(e.length);
  });
});

describe('installation sur un serveur vide', () => {
  it('l’aperçu ne crée rien, annonce les créations et simule les prochaines exécutions', async () => {
    const before = env.fake.channels.size;
    const plan = await analyze('BALANCED');
    expect(env.fake.channels.size).toBe(before);
    expect(plan.totals.createChannels).toBeGreaterThan(3);
    expect(plan.totals.createCategories).toBeGreaterThan(0);
    const ready = plan.automations.filter((a) => a.state === 'ready');
    expect(ready.length).toBeGreaterThan(8);
    expect(ready.every((a) => a.next.length > 0)).toBe(true);
    // Les rappels nominatifs ne sont jamais configurés sans décision.
    expect(plan.automations.find((a) => a.key === 'goals_reminders')?.state).toBe('decision');
    expect(plan.automations.find((a) => a.key === 'events_signup_reminder')?.state).toBe('decision');
  });

  it('refuse de créer des salons tant que l’interrupteur d’écriture du SERVER MANAGER est fermé', async () => {
    const plan = await analyze('ESSENTIAL');
    const r = await apply(plan);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('ecritures_desactivees');
    expect(textChannels().length).toBe(0);
  });

  it('crée catégories et salons, associe, vérifie la confidentialité et active ; salons réservés invisibles pour @everyone', async () => {
    await openWrites();
    const plan = await analyze('BALANCED');
    const r = await apply(plan);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.report.channels.filter((c) => c.action === 'create' && c.ok).length).toBe(plan.totals.createChannels);
    const cats = [...env.fake.channels.values()].filter((c) => c.type === 4);
    expect(cats.length).toBe(plan.totals.createCategories);
    // Salon financier : @everyone n'a pas le droit de le voir (VIEW_CHANNEL = 1 << 10) ; le rôle d'état-major, si.
    const fin = [...env.fake.channels.values()].find((c) => c.name === 'rapports-financiers')!;
    expect(fin).toBeDefined();
    const everyone = fin.overwrites.find((o) => o.id === env.deps.config.guildId)!;
    expect(BigInt(everyone.deny) & (1n << 10n)).toBe(1n << 10n);
    expect(fin.overwrites.some((o) => o.id === R_STAFF && (BigInt(o.allow) & (1n << 10n)) !== 0n)).toBe(true);
    // Jamais de droit Administrateur ni de mention collective accordés.
    for (const c of env.fake.channels.values()) for (const o of c.overwrites) expect(BigInt(o.allow) & (1n << 3n)).toBe(0n);
    // Flux public : lecture seule (SEND_MESSAGES refusé à @everyone).
    const news = [...env.fake.channels.values()].find((c) => c.name === 'actualités-rob-run')!;
    expect(BigInt(news.overwrites.find((o) => o.id === env.deps.config.guildId)!.deny) & (1n << 11n)).toBe(1n << 11n);
    // Automatisations associées et activées ; mentions vides.
    const configs = await listAutomationConfigs(db());
    const enabled = configs.filter((c) => c.enabled);
    expect(enabled.length).toBe(plan.automations.filter((a) => a.state === 'ready').length);
    for (const c of configs) expect(c.mentionRoleIds).toEqual([]);
    for (const c of enabled) expect(c.channelId).toMatch(/^\d{17,20}$/);
  });

  it('une SECONDE installation ne recrée aucun salon ni catégorie (idempotence)', async () => {
    await openWrites();
    const first = await apply(await analyze('BALANCED'));
    expect(first.ok).toBe(true);
    const count = env.fake.channels.size;
    const again = await analyze('BALANCED');
    expect(again.totals.createChannels).toBe(0);
    expect(again.totals.createCategories).toBe(0);
    expect(again.slots.filter((s) => s.automations.length > 0).every((s) => s.action === 'reuse')).toBe(true);
    const second = await apply(again);
    expect(second.ok).toBe(true);
    expect(env.fake.channels.size).toBe(count);
  });

  it('un plan périmé (serveur modifié depuis l’aperçu) est refusé', async () => {
    await openWrites();
    const plan = await analyze('BALANCED');
    env.fake.addChannel('860000000000000001', 'rapports-financiers');
    const r = await apply(plan);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('plan_modifie');
  });

  it('sans rôle détenant les droits nécessaires, le salon réservé est BLOQUÉ (jamais créé ouvert)', async () => {
    await db().rolePermission.deleteMany({ where: { roleId: R_STAFF } });
    const plan = await analyze('BALANCED');
    const fin = plan.slots.find((s) => s.slot === 'rapports-financiers')!;
    expect(fin.action).toBe('blocked');
    expect(plan.automations.find((a) => a.key === 'finance_weekly')?.state).toBe('blocked');
  });
});

describe('serveur déjà organisé', () => {
  it('réutilise les salons existants conformes, écarte un salon financier visible par tous, ne modifie aucun salon existant', async () => {
    env.fake.addChannel('850000000000000001', 'état-des-serveurs');
    env.fake.addChannel('850000000000000002', 'finances-ouvertes'); // public : refusé pour des données financières
    env.fake.addChannel('850000000000000003', 'rapports-financiers'); // public aussi
    env.fake.addChannel('850000000000000004', '📢 INFORMATIONS', [], 4);
    const snapshot = JSON.stringify([...env.fake.channels.values()].map((c) => [c.id, c.name, c.overwrites]));
    const plan = await analyze('BALANCED');
    const st = plan.slots.find((s) => s.slot === 'etat-serveurs')!;
    expect(st.action).toBe('reuse');
    expect(st.channelId).toBe('850000000000000001');
    expect(plan.categories.find((c) => c.id === 'info')?.reuseId).toBe('850000000000000004');
    const fin = plan.slots.find((s) => s.slot === 'rapports-financiers')!;
    // Le salon public « rapports-financiers » ne convient pas ; un homonyme ne doit pas être créé.
    expect(['blocked', 'create']).toContain(fin.action);
    if (fin.action === 'create') expect(fin.name).toMatch(/privé/);
    expect(fin.rejected.length).toBeGreaterThan(0);
    expect(fin.rejected.every((x) => x.why.includes('visible'))).toBe(true);
    await openWrites();
    const r = await apply(plan);
    if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
    // Les salons existants sont strictement inchangés.
    const after = JSON.stringify(
      [...env.fake.channels.values()].filter((c) => c.id.startsWith('85')).map((c) => [c.id, c.name, c.overwrites]),
    );
    expect(after).toBe(JSON.stringify((JSON.parse(snapshot) as [string][]).filter((c) => c[0].startsWith('85'))));
  });
});

describe('sauvegarde, suspension, restauration', () => {
  it('suspend toutes les automatisations puis restaure la configuration précédente', async () => {
    await openWrites();
    await apply(await analyze('BALANCED'));
    const active = (await listAutomationConfigs(db())).filter((c) => c.enabled).length;
    expect(active).toBeGreaterThan(5);
    const s = await suspendAll(deps(), ACTOR);
    expect(s.ok).toBe(true);
    expect((await listAutomationConfigs(db())).filter((c) => c.enabled).length).toBe(0);
    expect((await getAutopilotSettings(db())).suspended).toBe(true);
    const snaps = await listSnapshots(db());
    const pre = snaps.find((x) => x.kind === 'PRE_SUSPEND')!;
    expect(pre).toBeDefined();
    const back = await restoreSnapshot(deps(), ACTOR, pre.id, true);
    expect(back.ok).toBe(true);
    expect((await listAutomationConfigs(db())).filter((c) => c.enabled).length).toBe(active);
    expect((await getAutopilotSettings(db())).suspended).toBe(false);
    // Le journal des décisions garde la trace de chaque étape.
    const kinds = (await db().autopilotDecision.findMany()).map((d) => d.kind);
    expect(kinds).toEqual(expect.arrayContaining(['apply', 'suspend', 'restore']));
  });

  it('le journal des décisions est en ajout seul (modification et suppression refusées par la base)', async () => {
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'SAFE' });
    const row = await db().autopilotDecision.findFirstOrThrow();
    await expect(db().autopilotDecision.update({ where: { id: row.id }, data: { summary: 'x' } })).rejects.toThrow();
    await expect(db().autopilotDecision.delete({ where: { id: row.id } })).rejects.toThrow();
  });
});

describe('maintenance autonome', () => {
  async function installed() {
    await openWrites();
    const r = await apply(await analyze('ESSENTIAL'));
    expect(r.ok).toBe(true);
    return r.ok ? r.report : null;
  }

  it('détecte un salon supprimé ; en mode « Proposer » aucune correction n’est appliquée', async () => {
    const report = await installed();
    const victim = report!.channels.find((c) => c.slot === 'etat-bot')!;
    env.fake.channels.delete(victim.id!);
    const det = await detectAutopilotIssues(deps());
    expect(det.issues.some((i) => i.code === 'channel_missing')).toBe(true);
    const before = (await listAutomationConfigs(db())).filter((c) => c.enabled).length;
    const run = await runMaintenance(deps(), { force: true });
    expect(run.repaired).toEqual([]);
    expect((await listAutomationConfigs(db())).filter((c) => c.enabled).length).toBe(before);
  });

  it('en mode « Corrections non sensibles », désactive ce dont le salon a disparu, sans rien créer ni supprimer', async () => {
    const report = await installed();
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'SAFE' });
    const victim = report!.channels.find((c) => c.slot === 'etat-bot')!;
    env.fake.channels.delete(victim.id!);
    const channelsBefore = env.fake.channels.size;
    const run = await runMaintenance(deps(), { force: true });
    expect(run.repaired.length).toBeGreaterThan(0);
    expect(env.fake.channels.size).toBe(channelsBefore);
    const botCfg = (await listAutomationConfigs(db())).find((c) => c.key === 'tech_bot')!;
    expect(botCfg.enabled).toBe(false);
    const d = await db().autopilotDecision.findMany({ where: { kind: 'repair' } });
    expect(d.length).toBeGreaterThan(0);
    expect(d.every((x) => x.auto)).toBe(true);
  });

  it('le journal des constats est dédoublonné (même constat une seule fois par tranche de 6 h)', async () => {
    const report = await installed();
    env.fake.channels.delete(report!.channels.find((c) => c.slot === 'etat-bot')!.id!);
    await runMaintenance(deps(), { force: true });
    const n1 = await db().autopilotDecision.count({ where: { kind: 'issue' } });
    await runMaintenance(deps(), { force: true });
    expect(await db().autopilotDecision.count({ where: { kind: 'issue' } })).toBe(n1);
  });

  it('Discord injoignable : constat explicite, aucune « correction » hasardeuse', async () => {
    await installed();
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'SAFE' });
    env.fake.down = true;
    const run = await runMaintenance(deps(), { force: true });
    expect(run.detection?.issues.some((i) => i.code === 'discord_unreachable')).toBe(true);
    expect(run.repaired).toEqual([]);
    expect((await listAutomationConfigs(db())).filter((c) => c.enabled).length).toBeGreaterThan(0);
  });
});
