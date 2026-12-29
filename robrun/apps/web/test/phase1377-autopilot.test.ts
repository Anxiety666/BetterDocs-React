import { beforeEach, describe, expect, it } from 'vitest';
import {
  AUTOMATIONS,
  type AUTOPILOT_MODES,
  AUTOMATION_PLAN,
  NEEDS_DECISION,
  SLOTS,
  analyzeServer,
  applyPlan,
  getAutopilotSettings,
  listAutomationConfigs,
  listSnapshots,
  normalizeParams,
  presetPatch,
  recommendedStyle,
  restoreSnapshot,
  runMaintenance,
  monitorOnce,
  applyFinding,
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
    expect(b.filter((k) => !c.includes(k))).toEqual([]);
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
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'CONTROLLED' });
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

  const lost = async (slot = 'etat-bot') => {
    const report = await installed();
    const victim = report!.channels.find((c) => c.slot === slot)!;
    env.fake.channels.delete(victim.id!);
    return victim.id!;
  };
  const cfgs = async () => new Map((await listAutomationConfigs(db())).map(({ key, enabled, channelId }) => [key, { enabled, channelId }]));
  const enabledCount = async () => [...(await cfgs()).values()].filter((c) => c.enabled).length;
  const callFix = async (id: string) => {
    const rows = await db().$queryRaw<
      { r: { applied: boolean; reason?: string } }[]
    >`SELECT public."robrun_autopilot_autofix"(${id}, ARRAY[${OWNER_ID}]::text[]) AS r`;
    return rows[0]!.r;
  };

  it('SURVEILLANCE : détecte et recommande, ne prépare ni ne corrige rien', async () => {
    await lost();
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'MONITOR' });
    const before = await enabledCount();
    const w = await monitorOnce({ ...deps(), ownerDiscordIds: [OWNER_ID] }, { force: true });
    expect(w.issues).toBeGreaterThan(0);
    expect(w.prepared).toBe(0);
    expect(await enabledCount()).toBe(before);
    const f = await db().autopilotFinding.findMany();
    expect(f.length).toBeGreaterThan(0);
    expect(f.every((x) => x.status === 'OPEN' && x.proposal === null)).toBe(true);
  });

  it('ASSISTANCE : la correction est préparée (vérifiée en direct), appliquée seulement après validation humaine', async () => {
    await lost();
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'ASSIST', autoKinds: ['disable', 'rebind'] });
    const before = await enabledCount();
    const w = await monitorOnce({ ...deps(), ownerDiscordIds: [OWNER_ID] }, { force: true });
    expect(w.prepared).toBeGreaterThan(0);
    expect(w.autoApplied).toBe(0);
    expect(await enabledCount()).toBe(before);
    const prepared = await db().autopilotFinding.findFirstOrThrow({ where: { status: 'PREPARED', automationKey: 'tech_bot' } });
    const r = await applyFinding(deps(), ACTOR, prepared.id);
    expect(r.ok).toBe(true);
    expect((await cfgs()).get('tech_bot')!.enabled).toBe(false);
    expect((await db().autopilotFinding.findUniqueOrThrow({ where: { id: prepared.id } })).status).toBe('APPLIED');
    const again = await applyFinding(deps(), ACTOR, prepared.id);
    expect(again.ok).toBe(false);
  });

  it('AUTONOMIE CONTRÔLÉE : sans type de correction coché rien n’est appliqué ; une fois coché, désactive sans rien créer ni supprimer', async () => {
    await lost();
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'CONTROLLED' });
    const channelsBefore = env.fake.channels.size;
    const first = await monitorOnce({ ...deps(), ownerDiscordIds: [OWNER_ID] }, { force: true });
    expect(first.autoApplied).toBe(0);
    expect((await cfgs()).get('tech_bot')!.enabled).toBe(true);
    await saveAutopilotSettings(deps(), ACTOR, { autoKinds: ['disable'] });
    const run = await monitorOnce({ ...deps(), ownerDiscordIds: [OWNER_ID] }, { force: true });
    expect(run.autoApplied).toBeGreaterThan(0);
    expect(env.fake.channels.size).toBe(channelsBefore);
    expect((await cfgs()).get('tech_bot')!.enabled).toBe(false);
    const d = await db().autopilotDecision.findMany({ where: { kind: 'autofix' } });
    expect(d.length).toBeGreaterThan(0);
    expect(d.every((x) => x.auto)).toBe(true);
    expect(await db().auditLog.count({ where: { action: 'autopilot.autofix' } })).toBeGreaterThan(0);
  });

  it('INTERRUPTEUR D’URGENCE : plus aucune préparation ni correction, la détection continue', async () => {
    await lost();
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'CONTROLLED', autoKinds: ['disable', 'rebind'], emergencyStop: true });
    const before = await enabledCount();
    const w = await monitorOnce({ ...deps(), ownerDiscordIds: [OWNER_ID] }, { force: true });
    expect(w.issues).toBeGreaterThan(0);
    expect(w.prepared + w.autoApplied).toBe(0);
    expect(await enabledCount()).toBe(before);
    const f = await db().autopilotFinding.findFirstOrThrow();
    expect(await callFix(f.id)).toMatchObject({ applied: false, reason: 'arret_urgence' });
    await saveAutopilotSettings(deps(), ACTOR, { emergencyStop: false });
    expect((await monitorOnce({ ...deps(), ownerDiscordIds: [OWNER_ID] }, { force: true })).autoApplied).toBeGreaterThan(0);
  });

  it('PLAFONDS : au plus N corrections automatiques par heure, le reste attend la validation', async () => {
    const report = await installed();
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'CONTROLLED', autoKinds: ['disable'], maxAutoPerHour: 1 });
    for (const slot of ['etat-bot', 'incidents']) {
      const ch = report!.channels.find((c) => c.slot === slot);
      if (ch?.id) env.fake.channels.delete(ch.id);
    }
    const w = await monitorOnce({ ...deps(), ownerDiscordIds: [OWNER_ID] }, { force: true });
    expect(w.autoApplied).toBe(1);
    expect(await db().autopilotDecision.count({ where: { kind: 'autofix' } })).toBe(1);
  });

  it('la base refuse une correction hors périmètre (salon forgé, type non coché)', async () => {
    await installed();
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'CONTROLLED', autoKinds: ['rebind'] });
    const forged = await db().autopilotFinding.create({
      data: {
        dedupeKey: 'test:forge',
        code: 'channel_missing',
        severity: 'critical',
        automationKey: 'tech_bot',
        slot: 'etat-bot',
        message: 'x',
        fix: 'rebind',
        proposal: { kind: 'rebind', channelId: '123456789012345678', verifiedAt: new Date().toISOString() },
        status: 'PREPARED',
      },
    });
    expect((await callFix(forged.id)).applied).toBe(false);
    expect((await cfgs()).get('tech_bot')!.channelId).not.toBe('123456789012345678');
    const notAllowed = await db().autopilotFinding.create({
      data: {
        dedupeKey: 'test:dis',
        code: 'channel_missing',
        severity: 'critical',
        automationKey: 'tech_bot',
        message: 'x',
        fix: 'disable',
        proposal: { kind: 'disable' },
        status: 'PREPARED',
      },
    });
    expect(await callFix(notAllowed.id)).toMatchObject({ applied: false, reason: 'correction_non_autorisee' });
    expect((await cfgs()).get('tech_bot')!.enabled).toBe(true);
  });

  it('reprise après redémarrage du bot : retrouve les constats sans doublon, résout ceux qui ont disparu', async () => {
    const id = await lost();
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'ASSIST' });
    await monitorOnce({ ...deps(), ownerDiscordIds: [OWNER_ID] }, { force: true });
    const n = await db().autopilotFinding.count();
    await monitorOnce({ ...deps(), ownerDiscordIds: [OWNER_ID] }, { force: true });
    expect(await db().autopilotFinding.count()).toBe(n);
    expect((await db().autopilotFinding.findFirstOrThrow({ where: { status: 'PREPARED' } })).occurrences).toBeGreaterThanOrEqual(2);
    env.fake.addChannel(id, 'etat-bot', [], 0);
    await monitorOnce({ ...deps(), ownerDiscordIds: [OWNER_ID] }, { force: true });
    expect(await db().autopilotFinding.count({ where: { status: { in: ['OPEN', 'PREPARED'] }, code: 'channel_missing' } })).toBe(0);
    expect(await db().autopilotFinding.count({ where: { status: 'RESOLVED', code: 'channel_missing' } })).toBeGreaterThan(0);
  });

  it('respecte l’intervalle de surveillance et le réglage « surveillance désactivée »', async () => {
    await installed();
    await monitorOnce({ ...deps(), ownerDiscordIds: [OWNER_ID] }, { force: true });
    expect((await monitorOnce(deps())).reason).toBe('trop_tot');
    await saveAutopilotSettings(deps(), ACTOR, { watchEnabled: false });
    expect((await monitorOnce(deps())).reason).toBe('desactive');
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
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'CONTROLLED', autoKinds: ['disable', 'rebind'] });
    env.fake.down = true;
    const run = await runMaintenance(deps(), { force: true });
    expect(run.detection?.issues.some((i) => i.code === 'discord_unreachable')).toBe(true);
    expect(run.repaired).toEqual([]);
    expect(await db().autopilotDecision.count({ where: { kind: 'autofix' } })).toBe(0);
    expect((await listAutomationConfigs(db())).filter((c) => c.enabled).length).toBeGreaterThan(0);
  });
});
