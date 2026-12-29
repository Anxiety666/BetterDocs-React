import { writeFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  analyzeServer,
  AUTOMATION_PLAN,
  AUTOMATIONS,
  CATEGORIES,
  MODE_LABELS,
  SLOT_BY_ID,
  type CenterActor,
  type InstallPlan,
} from '@robrun/core';
import { centerDeps } from '@/server/handlers/discord-center';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, setup, type Env } from './helpers';

/**
 * PHASE 13.7.7 — Catalogue exhaustif des automatisations (configuration recommandée, fréquence, destination, aperçu), généré à partir du
 * plan réel en mode COMPLET sur un FAUX Discord. `AUTOPILOT_CATALOGUE_DUMP=<fichier.md>` écrit le document.
 */
let env: Env;
const ACTOR: CenterActor = { userId: 'user-owner', discordId: OWNER_ID, username: 'fondateur', ip: null };

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  await testPrisma().user.create({ data: { id: 'user-owner', discordId: OWNER_ID, username: 'fondateur', roleIds: [], inGuild: true } });
  env.fake.guildOwnerId = OWNER_ID;
  env.fake.addChannel('791000000000000010', 'général');
});

const cell = (t: string): string => t.replace(/\|/g, '\\|').replace(/\n/g, ' ');

describe('catalogue des automatisations SMART AUTOPILOT', () => {
  it('chaque automatisation du catalogue a une destination, une fréquence et une configuration recommandée', async () => {
    const r = await analyzeServer(centerDeps(env.deps), ACTOR, true, { mode: 'COMPLETE' });
    expect(r.ok).toBe(true);
    const plan: InstallPlan = r.ok ? r.plan : (undefined as never);
    expect(plan.automations).toHaveLength(AUTOMATIONS.length);
    expect(AUTOMATIONS).toHaveLength(39);
    const out: string[] = [
      '# Catalogue des automatisations SMART AUTOPILOT (39)',
      '',
      'Généré par `apps/web/test/phase1377j-catalogue.test.ts` à partir du plan réel en mode **Complet** sur un faux Discord. Toutes les automatisations sont **désactivées par défaut** ; rien n’est envoyé avant votre validation du plan. Aucune mention collective (`@everyone`, rôle) n’est jamais ajoutée.',
      '',
      '## Modes d’installation',
      ...(['ESSENTIAL', 'BALANCED', 'COMPLETE'] as const).map((m) => `- **${MODE_LABELS[m].label}** : ${MODE_LABELS[m].help}`),
      '',
      '## Vue d’ensemble',
      '',
      '| Automatisation | Clé | Mode minimal | Fréquence | Destination (salon proposé) | Accès |',
      '| --- | --- | --- | --- | --- | --- |',
    ];
    for (const a of plan.automations) {
      const slot = a.slot ? SLOT_BY_ID.get(a.slot) : null;
      const cat = slot ? CATEGORIES[slot.category].label : '—';
      out.push(
        `| ${cell(a.label)} | \`${a.key}\` | ${MODE_LABELS[AUTOMATION_PLAN[a.key]!.minMode].label} | ${cell(a.frequency)} | ${slot ? `#${slot.name} (${cell(cat)})` : 'à décider'} | ${slot ? (slot.access === 'perms' ? 'réservé aux rôles autorisés' : 'public en lecture seule') : '—'} |`,
      );
    }
    out.push('', '## Détail de chaque automatisation', '');
    for (const a of plan.automations) {
      const slot = a.slot ? SLOT_BY_ID.get(a.slot) : null;
      out.push(`### ${a.label} (\`${a.key}\`)`, '');
      out.push(`- **Pourquoi** : ${a.why}`);
      out.push(`- **Mode minimal** : ${MODE_LABELS[AUTOMATION_PLAN[a.key]!.minMode].label}`);
      out.push(`- **Fréquence recommandée** : ${a.frequency}`);
      out.push(`- **Planification** : ${a.schedule}`);
      if (a.thresholds) out.push(`- **Seuils** : ${a.thresholds}`);
      out.push(`- **Mentions** : ${a.mention}`);
      out.push(`- **Anti-spam** : ${a.antiSpam} (plafond général : 10 messages par salon et par heure)`);
      out.push(`- **Destination** : ${slot ? `#${slot.name} — ${slot.topic}` : 'à choisir par vous (aucune destination imposée)'}`);
      out.push(`- **État dans le plan** : ${a.state === 'decision' ? 'à décider par vous (jamais activée automatiquement)' : a.state}`);
      out.push(`- **Messages par jour** : ${a.perDay} ${a.perDayKind === 'max' ? '(maximum, seulement en cas d’alerte)' : '(programmés)'}`);
      if (a.preview) {
        out.push('', `> **${a.preview.title}** *(aperçu, valeurs fictives)*`, `> ${a.preview.description.replace(/\n/g, '\n> ')}`);
        for (const f of a.preview.fields) out.push(`> - ${f.name} : ${f.value.replace(/\n/g, ' ')}`);
      }
      out.push('');
      expect(a.frequency.length).toBeGreaterThan(0);
      expect(a.schedule.length).toBeGreaterThan(0);
      expect(a.why.length).toBeGreaterThan(0);
      expect(a.confidentiality.length).toBeGreaterThan(0);
    }
    const file = process.env.AUTOPILOT_CATALOGUE_DUMP;
    if (file) writeFileSync(file, out.join('\n'));
  });
});
