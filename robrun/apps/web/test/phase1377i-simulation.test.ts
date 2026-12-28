import { writeFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  analyzeServer,
  applyPlan,
  getDashboard,
  listDecisions,
  listFindings,
  monitorOnce,
  saveAutopilotSettings,
  type CenterActor,
  type InstallPlan,
} from '@robrun/core';
import { centerDeps } from '@/server/handlers/discord-center';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, setup, type Env } from './helpers';

/**
 * PHASE 13.7.7 — SIMULATION COMPLÈTE de bout en bout contre le FAUX Discord (jamais un vrai serveur) : serveur avant installation, analyse,
 * plan recommandé, catégories et salons proposés, automatisations configurées, aperçu de chaque publication, volume quotidien, résultat
 * après installation, détection puis réparation d'une anomalie fictive. `AUTOPILOT_SIM_DUMP=<fichier.md>` écrit le déroulé.
 */
const db = () => testPrisma();
let env: Env;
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
  'intel.view',
  'intel.manage',
  'bot.status.view',
  'settings.view',
  'discord.tickets.view',
  'discord.recruitment.view',
];

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.addRole(R_STAFF, 'Etat-major', 30);
  await db().discordRole.create({ data: { id: R_STAFF, name: 'Etat-major', position: 30 } });
  await db().rolePermission.createMany({ data: PERMS.map((permission) => ({ roleId: R_STAFF, permission })) });
  await db().user.create({ data: { id: 'user-owner', discordId: OWNER_ID, username: 'fondateur', roleIds: [], inGuild: true } });
  env.fake.guildOwnerId = OWNER_ID;
  env.fake.addRole(R_BOT, 'El Zobbot', 10, {
    permissions: String((1n << 4n) | (1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n)),
    managed: true,
    tags: { bot_id: '990000000000000001' },
  });
  env.fake.botRoles = [R_BOT];
  env.fake.addChannel('791000000000000010', 'général');
  env.fake.addChannel('791000000000000011', 'discussions');
});

const names = () => [...env.fake.channels.values()].map((c) => c.name).sort();

describe('simulation complète SMART AUTOPILOT (faux Discord)', () => {
  it('avant → analyse → plan → installation → après → anomalie → réparation', async () => {
    const out: string[] = ['# Simulation SMART AUTOPILOT (faux Discord, aucune action réelle)', ''];
    const step = (t: string) => out.push('', `## ${t}`, '');

    step('1. Le serveur avant installation');
    const before = names();
    out.push(before.map((n) => `- #${n}`).join('\n'));
    expect(before.length).toBeGreaterThanOrEqual(2);

    step('2. Analyse par AUTOPILOT (lecture seule)');
    const r = await analyzeServer(deps(), ACTOR, true, { mode: 'BALANCED' });
    expect(r.ok).toBe(true);
    const plan: InstallPlan = r.ok ? r.plan : (undefined as never);
    out.push(
      `Salons lus : ${plan.analysis.guildChannelCount}. Salons à créer : ${plan.totals.createChannels}, à réutiliser : ${plan.totals.reused}. Contradictions : ${plan.analysis.contradictions.length}.`,
    );
    expect(names()).toEqual(before);

    step('3. Plan recommandé : catégories et salons proposés');
    for (const c of plan.categories) out.push(`- Catégorie « ${c.name} » ${c.reuseId ? '(existante)' : '(à créer)'}`);
    for (const s of plan.slots.filter((x) => x.action !== 'unused'))
      out.push(`- #${s.name} — ${s.action} (${s.access === 'perms' ? 'réservé' : 'public'}) — ${s.automations.length} automatisation(s)`);

    step('4. Automatisations configurées et aperçu de chaque publication');
    for (const a of plan.automations.filter((x) => x.state !== 'excluded')) {
      out.push(`### ${a.label} (${a.state}) — ${a.frequency}`, `Planification : ${a.schedule}. Mention : ${a.mention}.`);
      if (a.preview) out.push('', `> **${a.preview.title}**`, `> ${a.preview.description.replace(/\n/g, '\n> ')}`);
      out.push('');
    }
    expect(plan.automations.filter((a) => a.state !== 'excluded' && a.preview).length).toBeGreaterThan(5);

    step('5. Volume quotidien estimé');
    out.push(
      `Messages programmés par jour : ${plan.volume.totalScheduledPerDay} ; alertes au plus par jour : ${plan.volume.totalAlertsMaxPerDay}.`,
    );
    for (const c of plan.volume.perChannel)
      out.push(`- #${c.name} : ${c.scheduledPerDay} programmé(s), ${c.alertsMaxPerDay} alerte(s) max — ${c.risk}`);
    for (const w of plan.volume.warnings) out.push(`- Avertissement : ${w}`);

    step('6. Installation (après autorisation) et résultat');
    await db().managerSettings.upsert({
      where: { id: 'manager' },
      update: { writeEnabled: true },
      create: { id: 'manager', writeEnabled: true },
    });
    const ap = await applyPlan(deps(), ACTOR, true, {
      mode: plan.mode,
      optionalSlots: [],
      activate: true,
      planHash: plan.hash,
      idempotencyKey: 'simulation-complete-000001-abcdefghij',
      canAdvanced: true,
    });
    expect(ap.ok).toBe(true);
    const report = ap.ok ? ap.report : (undefined as never);
    out.push(
      `Salons créés : ${report.channels.filter((c) => c.action === 'create' && c.ok).length}. Sauvegarde préalable : ${report.snapshotId ? 'oui' : 'non'}.`,
    );
    const dash = await getDashboard(deps());
    out.push(`Automatisations actives : ${dash.totals.active}, inactives : ${dash.totals.inactive}.`);
    out.push(
      '',
      'Serveur après installation :',
      names()
        .map((n) => `- #${n}`)
        .join('\n'),
    );
    expect(names().length).toBeGreaterThan(before.length);
    for (const n of before) expect(names()).toContain(n);

    step('7. Anomalie fictive : un salon utilisé par le bot est supprimé');
    const victim = report.channels.find((c) => c.slot === 'etat-bot')!;
    env.fake.channels.delete(victim.id!);
    out.push(`Le salon #${victim.name} disparaît du serveur.`);
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'ASSIST', autoKinds: ['disable'] });
    const w1 = await monitorOnce({ ...deps(), ownerDiscordIds: [OWNER_ID] }, { force: true });
    expect(w1.issues).toBeGreaterThan(0);
    const findings = await listFindings(db());
    out.push(`Détection : ${w1.issues} constat(s) ; correction préparée (rien d’appliqué en niveau Assistance) : ${w1.prepared}.`);
    for (const f of findings.filter((x) => x.status === 'PREPARED')) out.push(`- ${f.message}`);

    step('8. Réparation automatique (niveau Contrôlé, autorisée)');
    await saveAutopilotSettings(deps(), ACTOR, { autonomy: 'CONTROLLED', autoKinds: ['disable'] });
    const w2 = await monitorOnce({ ...deps(), ownerDiscordIds: [OWNER_ID] }, { force: true });
    expect(w2.autoApplied).toBeGreaterThan(0);
    out.push(
      `Corrections appliquées par le bot : ${w2.autoApplied} (désactivation de l’automatisation orpheline, jamais de salon créé ou supprimé).`,
    );
    const decisions = await listDecisions(db(), 10);
    for (const d of decisions) out.push(`- [${d.kind}${d.auto ? ', auto' : ''}] ${d.summary}`);

    step('9. Rappel');
    out.push(
      'Tout ceci s’est passé contre un faux Discord en mémoire. Aucune installation, aucun message, aucune modification sur votre vrai serveur.',
    );
    if (process.env.AUTOPILOT_SIM_DUMP) writeFileSync(process.env.AUTOPILOT_SIM_DUMP, out.join('\n') + '\n');
  });
});
