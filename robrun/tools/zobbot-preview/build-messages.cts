// Atelier de prévisualisation d'El Zobbot — ÉTAPE 1 : construit les messages avec les VRAIS constructeurs du cœur (aucune copie du texte),
// aux valeurs fictives. Rien n'est envoyé à Discord, aucune base ni réseau. Sortie : tools/reports/zobbot/messages.json
//   node node_modules/tsx/dist/cli.mjs tools/zobbot-preview/build-messages.ts
import fs from 'node:fs';
import path from 'node:path';
import {
  AUTOMATIONS,
  GROUP_LABELS,
  PRESET_STYLES,
  PRESET_STYLE_LABELS,
  applyCustomization,
  buildCustomSample,
  buildPreset,
  presetLinkOf,
  recommendedStyle,
  withSiteButton,
} from '@robrun/core';
import {
  callout,
  headline,
  inlineStats,
  meter,
  nextStep,
  problemBlock,
  siteButton,
  statLine,
  subtitle,
  COLOR,
  FOOTER,
  SEPARATOR,
} from '../../apps/bot/src/commands/design';

const SITE = 'https://exemple.invalide';
const NOW = new Date('2027-01-15T18:30:00.000Z'); // date fixe : galerie reproductible
const ROLE_PREVIEW = '710000000000000099';

const messages: unknown[] = [];
for (const def of AUTOMATIONS) {
  for (const style of PRESET_STYLES) {
    const p = buildPreset(def['key'], style);
    if (!p) continue;
    const body = buildCustomSample(
      def,
      'ROB RUN',
      { title: p.title, body: p.body, color: p.color, mentionRoleIds: [], delivery: 'full' },
      NOW,
    );
    messages.push({
      kind: 'automation',
      automation: def['key'],
      group: def.group,
      groupLabel: GROUP_LABELS[def.group],
      label: def.label,
      style,
      styleLabel: PRESET_STYLE_LABELS[style].label,
      recommended: recommendedStyle(def) === style,
      body: withSiteButton(body, SITE, presetLinkOf(def['key'])),
    });
  }
}

// Variantes : rôle mentionné (aperçu de la mention telle que Discord l'afficherait ; aucune notification réelle) et mode anonymisé.
const first = AUTOMATIONS[0]!;
const pm = buildPreset(first['key'], 'professional')!;
const base = buildCustomSample(
  first,
  'ROB RUN',
  { title: pm.title, body: pm.body, color: pm.color, mentionRoleIds: [], delivery: 'full' },
  NOW,
);
const variant = (label: string, styleLabel: string, body: unknown) => ({
  kind: 'automation',
  automation: first['key'],
  group: 'extra',
  groupLabel: 'Variantes',
  label,
  style: 'professional',
  styleLabel,
  recommended: false,
  body,
});
messages.push(
  variant(
    `${first.label} (avec rôle mentionné)`,
    'Professionnel',
    withSiteButton(
      applyCustomization(
        base,
        first,
        { title: null, body: null, color: null, mentionRoleIds: [ROLE_PREVIEW], delivery: 'full' },
        { siteName: 'ROB RUN', now: NOW },
        { mentions: true },
      ),
      SITE,
      presetLinkOf(first['key']),
    ),
  ),
  variant(
    `${first.label} (mode anonymisé)`,
    'Anonymisé',
    buildCustomSample(first, 'ROB RUN', { title: null, body: null, color: null, mentionRoleIds: [], delivery: 'anonymous' }, NOW),
  ),
);

// Briques de design des commandes du bot (vrais composants de apps/bot/src/commands/design.ts), assemblées avec des chiffres fictifs.
const embed = (title: string, color: number, description: string, fields: { name: string; value: string; inline?: boolean }[] = []) => ({
  embeds: [{ title, color, description, ...(fields.length ? { fields } : {}), footer: { text: FOOTER } }],
  allowed_mentions: { parse: [] },
});
const btn = siteButton(SITE, '/banque', 'Ouvrir la banque');
const command = (automation: string, label: string, body: unknown) => ({
  kind: 'command',
  automation,
  group: 'commands',
  groupLabel: 'Commandes d’exemple',
  label,
  style: '',
  styleLabel: '',
  recommended: false,
  body,
});
messages.push(
  command('banque', '/banque (assemblage fictif)', {
    ...embed(
      headline('bank', 'Banque du clan'),
      COLOR.brand,
      [
        subtitle('Session 1 · valeurs fictives'),
        '',
        statLine('Solde', '1 250 000 pièces'),
        statLine('Variation 7 j', '+410 000 pièces'),
        '',
        callout('success', 'Rapprochement à jour.'),
        nextStep('Ouvrez la banque pour le détail.'),
      ].join('\n'),
      [
        { name: 'Objectif', value: `${meter(640000, 1000000)} 64 %`, inline: true },
        {
          name: 'Cette semaine',
          value: inlineStats([
            ['Rapporté', '120 k'],
            ['Dépensé', '45 k'],
          ]),
          inline: false,
        },
      ],
    ),
    ...(btn ? { components: [{ type: 1, components: [btn] }] } : {}),
  }),
  command(
    'erreur',
    'Message d’erreur expliquée',
    embed(
      headline('error', 'Action impossible'),
      COLOR.danger,
      [
        problemBlock({
          problem: 'Le bot ne peut pas écrire dans ce salon.',
          cause: 'Il manque la permission « Envoyer des messages ».',
          fix: 'Ajoutez la permission au rôle du bot dans ce salon, puis réessayez.',
        }),
        SEPARATOR,
        callout('warning', 'Rien n’a été envoyé.'),
      ].join('\n'),
    ),
  ),
);

const out = path.resolve('tools/reports/zobbot');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(
  path.join(out, 'messages.json'),
  `${JSON.stringify({ site: SITE, generatedFor: NOW.toISOString(), messages }, null, 2)}\n`,
);
console.log(`${messages.length} messages construits (${AUTOMATIONS.length} automatisations × ${PRESET_STYLES.length} styles + variantes).`);
