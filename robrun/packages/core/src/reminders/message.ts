import { escapeMarkdown } from '../events/embed';
import type { DiscordMessageBody } from '../discord/types';

/** Rouge EL ZOBIUM : même teinte que le site (`--color-crimson`) et les autres embeds du bot. */
export const BRAND_RED = 0xc0392b;
export const REMINDER_OPTOUT_ID = 'rem:stop';
export const REMINDER_MAX_CUSTOM = 1200;

export const DEFAULT_REMINDER_TEXT = [
  'Salut {pseudo},',
  '',
  'Tu n’as pas encore activé ton accès à l’espace membre du clan.',
  '',
  'Cette connexion est importante pour nous permettre de gérer correctement tes contributions, tes finances, les opérations du clan et les différentes sessions de jeu.',
  '',
  'La connexion est gratuite, sécurisée et s’effectue directement avec ton compte Discord.',
  '',
  'Merci de prendre quelques instants pour te connecter afin de faciliter l’organisation du clan.',
].join('\n');

/** Pseudo sans mise en forme ni mention possible. */
const safeName = (name: string) => escapeMarkdown(name.replace(/[@<>#`]/g, '').trim() || 'membre').slice(0, 64);

/** Remplace `{pseudo}` ; toute autre variable est laissée telle quelle (aucune donnée du membre n'est injectée). */
export function renderReminderText(template: string | null | undefined, name: string): string {
  return (template?.trim() ? template : DEFAULT_REMINDER_TEXT).replaceAll('{pseudo}', safeName(name));
}

/** Contrôle d'un texte personnalisé : longueur, aucune mention, aucun lien (le seul lien est celui des boutons). */
export function validateReminderText(text: string): string | null {
  if (text.length > REMINDER_MAX_CUSTOM) return `Le message est limité à ${REMINDER_MAX_CUSTOM} caractères.`;
  if (/@everyone|@here|<@|<#|https?:\/\//i.test(text))
    return 'Le message ne peut contenir ni mention ni lien : les boutons portent les liens du site.';
  return null;
}

export interface ReminderMessageInput {
  name: string;
  siteName: string;
  /** Origine du site (domaine configuré) ; absent = boutons de liens omis. */
  siteUrl: string | null;
  custom: string | null | undefined;
  footerNumber?: string;
}

/** Message privé : embed + boutons « Se connecter » / conditions / confidentialité (liens vers le site) et « Ne plus recevoir de rappels ». */
export function buildReminderMessage(i: ReminderMessageInput): DiscordMessageBody {
  const links = i.siteUrl
    ? [
        { type: 2, style: 5, label: 'Se connecter', emoji: { name: '🔗' }, url: `${i.siteUrl}/connexion` },
        { type: 2, style: 5, label: 'Conditions d’utilisation', emoji: { name: '📜' }, url: `${i.siteUrl}/conditions-utilisation` },
        { type: 2, style: 5, label: 'Politique de confidentialité', emoji: { name: '🔒' }, url: `${i.siteUrl}/confidentialite` },
      ]
    : [];
  return {
    embeds: [
      {
        title: `${i.siteName} — Connexion à l’espace membre`.slice(0, 256),
        description: renderReminderText(i.custom, i.name).slice(0, 4000),
        color: BRAND_RED,
        footer: { text: `${i.siteName} · Rappel${i.footerNumber ? ` n° ${i.footerNumber}` : ''}`.slice(0, 2048) },
      },
    ],
    // Aucune mention possible dans un message privé de rappel.
    allowed_mentions: { parse: [], roles: [], users: [] },
    components: [
      {
        type: 1,
        components: [...links, { type: 2, style: 2, label: 'Ne plus recevoir de rappels', custom_id: REMINDER_OPTOUT_ID }],
      },
    ],
  };
}
