import type { DiscordMessageBody } from '../discord/types';
import { escapeMarkdown } from '../events/embed';
import { AUTOMATIONS, getAutomation, GROUP_LABELS, type AutomationDef } from './constants';

/** Pied de message qui identifie une exécution : une reprise après coupure reconnaît un message déjà publié (aucun doublon). */
export const AUTOMATION_MARKER_PREFIX = 'Automatisation n° ';

export const AUTOMATION_COLORS = {
  info: 0x3498db,
  good: 0x2ecc71,
  warn: 0xe67e22,
  alert: 0xe74c3c,
  neutral: 0x95a5a6,
  brand: 0xc0392b,
} as const;

export const clip = (text: string, max: number): string => {
  const chars = [...text];
  return chars.length <= max ? text : `${chars.slice(0, max - 1).join('')}…`;
};
/** Texte libre → une ligne, Markdown et liens neutralisés, longueur bornée. */
// Caractères de contrôle et de direction du texte (bidi) retirés : un pseudo ne doit pas inverser l'affichage d'un message.
const isInvisible = (code: number) =>
  code < 0x20 ||
  (code >= 0x7f && code <= 0x9f) ||
  (code >= 0x200b && code <= 0x200f) ||
  (code >= 0x202a && code <= 0x202e) ||
  (code >= 0x2066 && code <= 0x2069) ||
  code === 0xfeff;
const stripInvisible = (text: string) => [...text].map((c) => (isInvisible(c.codePointAt(0)!) ? ' ' : c)).join('');
export const safe = (text: string, max = 80): string => clip(escapeMarkdown(stripInvisible(text).replace(/\s+/g, ' ').trim()), max);

export interface EmbedInput {
  title: string;
  color: number;
  siteName: string;
  description?: string;
  fields?: { name: string; value: string; inline?: boolean }[];
  /** Identifiants Discord à mentionner (les seuls qui seront notifiés). */
  mentionUserIds?: string[];
  /** Rôles à mentionner (choisis par l'administrateur ; jamais @everyone ni @here). */
  mentionRoleIds?: string[];
  at?: Date;
}

export function buildEmbedMessage(i: EmbedInput): DiscordMessageBody {
  let budget = 5500 - (i.title.length + (i.description ? Math.min(i.description.length, 3000) : 0));
  const fields = (i.fields ?? [])
    .slice(0, 12)
    .map((f) => ({ name: clip(f.name, 256), value: clip(f.value || '—', 700), inline: f.inline ?? false }))
    // Discord refuse un embed de plus de 6000 caractères au total : on s'arrête avant (la description reste prioritaire).
    .filter((f) => (budget -= f.name.length + f.value.length) >= 0);
  const embed: Record<string, unknown> = {
    title: clip(i.title, 256),
    color: i.color,
    author: { name: safe(`${i.siteName} · Automatisation`, 256) },
    ...(i.description ? { description: clip(i.description, 3000) } : {}),
    ...(fields.length ? { fields } : {}),
    timestamp: (i.at ?? new Date()).toISOString(),
  };
  const users = [...new Set(i.mentionUserIds ?? [])].slice(0, 25);
  const roles = [...new Set(i.mentionRoleIds ?? [])].slice(0, 5);
  const mentions = [...roles.map((id) => `<@&${id}>`), ...users.map((id) => `<@${id}>`)];
  return {
    ...(mentions.length ? { content: mentions.join(' ') } : {}),
    embeds: [embed],
    // Mentions EXPLICITES uniquement : jamais @everyone ni @here ; un rôle seulement s'il est choisi par l'administrateur.
    allowed_mentions: { parse: [], roles, ...(users.length ? { users } : {}) },
  };
}

/** Ajoute le repère d'exécution en pied du premier embed. */
export function withMarker(body: DiscordMessageBody, marker: string): DiscordMessageBody {
  const [first, ...rest] = body.embeds as Record<string, unknown>[];
  const clean = marker.replace(/[^a-f0-9]/gi, '').slice(0, 12);
  return { ...body, embeds: [{ ...first, footer: { text: `${AUTOMATION_MARKER_PREFIX}${clean}` } }, ...rest] };
}

const SAMPLE_LINES: Record<string, { color: number; description?: string; fields?: [string, string][] }> = {
  finance_daily: {
    color: AUTOMATION_COLORS.info,
    fields: [
      ['🏦 Solde de la banque', '1 250 000 pièces'],
      ['Rapporté', '120 000 pièces\n14 opération(s)'],
      ['Dépensé', '45 000 pièces\n6 opération(s)'],
      ['Variation', '+75 000 pièces'],
    ],
  },
  finance_weekly: {
    color: AUTOMATION_COLORS.info,
    fields: [
      ['🏦 Solde de la banque', '1 250 000 pièces'],
      ['Rapporté', '620 000 pièces\n+9 % vs semaine précédente'],
      ['Dépensé', '210 000 pièces\n+12 % vs semaine précédente'],
      ['Variation', '+410 000 pièces\nSemaine précédente : +380 000 pièces'],
    ],
  },
  treasury_trend: {
    color: AUTOMATION_COLORS.info,
    fields: [
      ['Début de période', '1 000 000 pièces'],
      ['Fin de période', '1 250 000 pièces'],
      ['Variation', '+250 000 pièces'],
    ],
  },
  top_contributors: {
    color: AUTOMATION_COLORS.good,
    description: '🥇 Joueur A — **210 000 pièces**\n🥈 Joueur B — **180 000 pièces**\n🥉 Joueur C — **95 000 pièces**',
  },
  goals_report: {
    color: AUTOMATION_COLORS.info,
    description: 'Objectif collectif : 640 000 / 1 000 000 pièces (64 %)\nRôle « Membres » : 7 membres sur 10 ont atteint l’objectif',
  },
  goals_reminders: {
    color: AUTOMATION_COLORS.warn,
    description: 'Il reste du temps pour atteindre l’objectif de la semaine. Consultez votre fiche sur le site.',
  },
  finance_alerts: {
    color: AUTOMATION_COLORS.alert,
    fields: [
      ['Retrait', '500 000 pièces'],
      ['Pourquoi', 'Au-dessus du seuil fixé'],
      ['Référence', '`ab12cd34ef`'],
    ],
  },
  members_never_logged: {
    color: AUTOMATION_COLORS.info,
    description: '3 membres ne se sont jamais connectés au site.\n• Joueur D\n• Joueur E\n• Joueur F',
  },
  recruits_followup: {
    color: AUTOMATION_COLORS.info,
    description: 'Joueur G est recrue depuis 14 jours : à évaluer par l’état-major. Aucun changement de rôle n’est fait automatiquement.',
  },
  community_applications: {
    color: AUTOMATION_COLORS.warn,
    description:
      '4 candidature(s) à examiner : 1 attend depuis plus de 3 jour(s). Le détail se consulte dans le centre de recrutement du site.',
  },
  community_tickets: {
    color: AUTOMATION_COLORS.alert,
    description: 'Tickets en retard ou urgents : n° 12, n° 15. Ce signalement n’est envoyé qu’une fois par ticket.',
  },
  clan_monthly_report: {
    color: AUTOMATION_COLORS.info,
    description: 'Nombres agrégés du mois écoulé. Aucun nom, aucun message, aucun montant.',
    fields: [
      ['Arrivées / départs', '24 / 9'],
      ['Opérations tenues', '12'],
      ['Présences validées', '88'],
      ['Tickets ouverts', '14'],
      ['Candidatures reçues', '7'],
    ],
  },
  leaderboard_weekly: {
    color: AUTOMATION_COLORS.good,
    description: '**1.** Joueur A — 420 points\n**2.** Joueur B — 380 points\n**3.** Joueur C — 310 points',
  },
  leaderboard_monthly: {
    color: AUTOMATION_COLORS.good,
    description: '**1.** Joueur A — 1 650 points\n**2.** Joueur B — 1 420 points\n**3.** Joueur C — 1 210 points',
  },
  collective_goals_summary: {
    color: AUTOMATION_COLORS.info,
    description: '• **Mille opérations ensemble** — 640 / 1 000 (64 %)\n• **Dix recrues intégrées** — 7 / 10 (70 %)',
  },
  availability_collection: {
    color: AUTOMATION_COLORS.info,
    description: '18 membre(s) sur 42 ont déjà indiqué leurs disponibilités. C’est facultatif.',
  },
  community_poll: {
    color: AUTOMATION_COLORS.info,
    description: 'Quelle activité privilégier cette semaine ?\n\nVotez avec le sondage ci-dessous (72 h).',
  },
  tech_bot_report: {
    color: AUTOMATION_COLORS.good,
    fields: [
      ['État actuel', 'Connecté'],
      ['Messages envoyés', '96'],
      ['Échecs', '1'],
      ['Incidents techniques', '0'],
    ],
  },
  community_recruitment_review: {
    color: AUTOMATION_COLORS.info,
    fields: [
      ['Reçues', '6'],
      ['Acceptées', '3'],
      ['Refusées', '1'],
      ['En attente', '2'],
      ['Délai moyen de réponse', '18 h'],
    ],
  },
  community_tickets_summary: {
    color: AUTOMATION_COLORS.info,
    fields: [
      ['Ouverts', '9'],
      ['Clôturés', '8'],
      ['En cours', '3'],
      ['Première réponse (moyenne)', '42 min'],
    ],
  },
  community_welcome: {
    color: AUTOMATION_COLORS.info,
    fields: [
      ['Arrivées', '9'],
      ['Départs', '3'],
      ['Intégrations terminées', '7'],
    ],
  },
  community_onboarding: {
    color: AUTOMATION_COLORS.info,
    description: '2 membres n’ont pas terminé l’intégration.\n• Joueur H\n• Joueur I',
  },
  members_inactivity: {
    color: AUTOMATION_COLORS.warn,
    description: '2 membres ne se sont pas connectés au site depuis 30 jours (ce n’est pas l’activité en jeu).',
  },
  staff_report: {
    color: AUTOMATION_COLORS.info,
    fields: [
      ['Effectif', '42 membres'],
      ['Recrues à évaluer', '2'],
      ['Jamais connectés', '3'],
      ['Inactifs sur le site', '4'],
      ['Prochaines opérations', '2'],
    ],
  },
  events_digest: {
    color: AUTOMATION_COLORS.info,
    description: '• samedi 12 décembre à 20:30 — Raid (6 présents sur 10)\n• dimanche 13 décembre à 18:00 — Escorte (3 présents)',
  },
  events_signup_reminder: {
    color: AUTOMATION_COLORS.warn,
    description: 'L’opération « Raid » commence demain à 20:30. Pensez à répondre sur le site ou dans le salon de l’opération.',
  },
  events_low_participation: {
    color: AUTOMATION_COLORS.warn,
    description:
      '« Raid » commence dans **10 h** avec **1 présent** annoncé (minimum souhaité : 3).\n**Que faire :** relancez les inscriptions ou décalez l’opération depuis le site.',
  },
  events_attendance_summary: { color: AUTOMATION_COLORS.good, description: '« Raid » : 6 présents, 1 absent sans prévenir.' },
  tech_bot: {
    color: AUTOMATION_COLORS.alert,
    description:
      'Le bot a été interrompu pendant **12 minutes** puis redémarré.\n**Que faire :** vérifiez l’hébergement du bot ; aucune donnée n’est perdue.',
  },
  tech_sync: {
    color: AUTOMATION_COLORS.alert,
    description:
      'La synchronisation Discord échoue depuis **20 minutes**.\n**Que faire :** contrôlez les droits du bot sur le serveur puis relancez la synchronisation.',
  },
  tech_finance_failures: {
    color: AUTOMATION_COLORS.alert,
    description:
      '**2 notifications financières** n’ont pas pu être publiées. Les opérations restent enregistrées.\n**Que faire :** vérifiez le salon choisi dans Configuration et les droits du bot dessus.',
  },
  game_server_opened: {
    color: AUTOMATION_COLORS.good,
    description:
      '• **Rocky Campos** — Europe, nouveaux joueurs, ouvert il y a 2 h\n• **Frosty Laguna** — Amérique du Nord, vétérans, ouvert il y a 1 h',
  },
  game_opening_soon: {
    color: 0xc0392b,
    fields: [
      ['Région', 'Europe'],
      ['Ouverture prévue', 'ce soir à 18:00 (heure de Paris)'],
      ['Compte à rebours', 'dans 5 min'],
    ],
  },
  game_wipe_estimate: {
    color: AUTOMATION_COLORS.warn,
    description:
      'Le serveur du clan (Lone Springs) devrait fermer vers samedi 18:00 : ESTIMATION d’après la durée de vie des serveurs déjà fermés, pas une date annoncée.',
  },
  game_clan_server_closed: {
    color: AUTOMATION_COLORS.alert,
    description:
      'Le serveur du clan (Lone Springs) est constaté fermé. Aucune remise à zéro financière n’a été lancée : un administrateur principal doit décider.',
  },
  game_news: {
    color: AUTOMATION_COLORS.info,
    description: '**Mise à jour 1.2** — Correctifs et équilibrage des armes.\nPublication originale : lien dans le message.',
  },
  game_summary: {
    color: AUTOMATION_COLORS.info,
    fields: [
      ['Joueurs sur Steam', '234 000'],
      ['Sur 24 h', '+3,2 %'],
      ['Serveurs ouverts', '467'],
      ['Serveur du clan', 'Lone Springs'],
    ],
  },
  game_daily_tip: {
    color: AUTOMATION_COLORS.info,
    description:
      '**Repérer avant de braquer**\nObserver les patrouilles et les issues avant d’entrer évite la plupart des échecs.\n\nFiche : « Exemple d’astuce » — niveau Débutant\nSource : encyclopédie ROB RUN du clan',
  },
  game_providers: {
    color: AUTOMATION_COLORS.alert,
    description: 'MetaForge ne répond plus depuis 45 minutes : les informations affichées sont périmées.',
  },
};

/**
 * Aperçu et test : message d'EXEMPLE aux valeurs fictives, jamais de donnée réelle. Quiconque a le droit de configurer l'automatisation
 * peut donc l'afficher sans que cela expose des finances ou des membres à qui n'y a pas droit.
 */
export function buildSampleMessage(def: AutomationDef, siteName: string): DiscordMessageBody {
  const sample = SAMPLE_LINES[def.key] ?? { color: AUTOMATION_COLORS.neutral };
  return buildEmbedMessage({
    title: `Exemple — ${def.label}`,
    color: sample.color,
    siteName,
    description: [sample.description, 'Message d’exemple : les valeurs sont fictives.'].filter(Boolean).join('\n\n'),
    ...(sample.fields ? { fields: sample.fields.map(([name, value]) => ({ name, value, inline: !name.startsWith('🏦') })) } : {}),
  });
}

/** Aperçu lisible par le site (texte), sans appel à Discord. */
export function previewOf(
  automationKey: string,
  siteName: string,
): { title: string; description: string; fields: { name: string; value: string }[] } | null {
  const def = getAutomation(automationKey);
  if (!def) return null;
  const embed = buildSampleMessage(def, siteName).embeds[0] as {
    title: string;
    description?: string;
    fields?: { name: string; value: string }[];
  };
  return { title: embed.title, description: embed.description ?? '', fields: embed.fields ?? [] };
}

export const GROUPS_IN_ORDER = (['finance', 'members', 'events', 'game', 'tech'] as const).map((g) => ({
  group: g,
  label: GROUP_LABELS[g],
  automations: AUTOMATIONS.filter((a) => a.group === g).map((a) => a.key),
}));
