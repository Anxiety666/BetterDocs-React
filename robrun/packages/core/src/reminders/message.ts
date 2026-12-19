import { escapeMarkdown } from '../events/embed';
import { MESSAGE_ICON, iconThumbnail } from '../discord/icon-thumb';
import type { DiscordMessageBody } from '../discord/types';

/** Rouge EL ZOBIUM : même teinte que le site (`--color-crimson`) et les autres embeds du bot. */
export const BRAND_RED = 0xc0392b;
export const REMINDER_OPTOUT_ID = 'rem:stop';
export const REMINDER_MAX_CUSTOM = 1200;

export const DEFAULT_REMINDER_TEXT = [
  'Salut {pseudo},',
  '',
  'Ton accès à l’espace membre du clan n’est pas encore activé.',
  '',
  '**Ce que tu y trouves** : tes contributions et ton bilan, les opérations du clan (réponds Présent en un clic), les annonces du staff et l’Académie pour progresser.',
  '',
  '**Comment faire** : clique sur « Se connecter » ci-dessous et autorise ton compte Discord. C’est gratuit, sécurisé, sans mot de passe, et ça prend moins d’une minute.',
  '',
  'Tu ne souhaites plus recevoir ces rappels ? Utilise le bouton gris : plus aucun message ne te sera envoyé.',
].join('\n');

/** Pseudo sans mise en forme ni mention possible. */
const safeName = (name: string) =>
  escapeMarkdown(name.replace(/[@<>#`\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '').trim() || 'membre').slice(0, 64);

/** Remplace `{pseudo}` ; toute autre variable est laissée telle quelle (aucune donnée du membre n'est injectée). */
export function renderReminderText(template: string | null | undefined, name: string): string {
  // Défense en profondeur : un texte enregistré avant le durcissement de la validation n'est jamais envoyé s'il contient un lien.
  const usable = template?.trim() && validateReminderText(template) === null ? template : DEFAULT_REMINDER_TEXT;
  const who = safeName(name);
  return usable.replaceAll('{pseudo}', () => who);
}

/** Extensions de domaine reconnues dans un texte (une adresse sans schéma, ou avec des points déguisés, reste un lien pour Discord). */
const TLDS =
  'com|net|org|info|biz|fr|be|ch|de|es|it|nl|uk|us|eu|ca|ru|io|gg|me|co|tv|cc|ws|ly|gl|to|sh|xyz|app|dev|link|site|online|shop|store|fun|club|top|vip|gift|lat|live|chat|click|page|cloud|tech|pro|icu|cn|jp|br|in|ai|im|is|fm|tk|ml|su|pw|zip|lol|gd|pl|se|art|one|life|ga|cf|gq|mov|bz|tw|kr|id|ro|ua|pt|at|dk|no|fi|cz|world|network|space|website|today|news|games|team|zone|agency';
const LINK_PATTERNS: RegExp[] = [
  /[a-z][a-z0-9+.-]*:\/\//, // tout schéma : https://, discord://, ftp://…
  /\b(?:mailto|javascript|data|vbscript|file|tel|sms):/,
  /\bhxxps?\b|\bwww\./,
  new RegExp(`[\\p{L}\\p{N}-]+\\.(?:${TLDS})(?![\\p{L}\\p{N}])`, 'u'), // exemple.com, discord.gg, t.me, bit.ly…
  /\b\d{1,3}(?:\.\d{1,3}){3}\b/, // adresse IP
  /\b(?:discord(?:app)?|dsc|invite)\b.{0,12}\b(?:gg|com|me|io|gift|link)\b/, // « discord gg », « discord (dot) com »
  /\/(?:invite|gift)\/[a-z0-9]/,
];

/**
 * Forme canonique d'un texte pour y chercher des liens : compatibilité Unicode (NFKC : lettres pleine largeur, ligatures),
 * suppression des caractères invisibles, minuscules, points déguisés (« [.] », « (dot) », « 。 ») ramenés à « . ».
 */
function canonical(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g, '')
    .toLowerCase()
    .replace(/[。｡．·•∙]/g, '.')
    .replace(/\s*[[({<]\s*(?:\.|dot|point)\s*[\])}>]\s*/g, '.')
    .replace(/\s+(?:dot|point)\s+/g, '.');
}

/**
 * Contrôle d'un texte personnalisé : longueur, aucune mention, aucun caractère de contrôle ou de sens de lecture caché, aucun lien
 * (avec ou sans schéma, adresses déguisées, invitations Discord) : les seuls liens sont ceux des boutons, vers le site configuré.
 */
export function validateReminderText(text: string): string | null {
  if (text.length > REMINDER_MAX_CUSTOM) return `Le message est limité à ${REMINDER_MAX_CUSTOM} caractères.`;
  if (/@everyone|@here|<@|<#|<\/|<:|<a:|<id:/i.test(text))
    return 'Le message ne peut contenir aucune mention : les boutons portent les liens du site.';
  if (
    // eslint-disable-next-line no-control-regex -- recherche volontaire de caractères de contrôle (hors retour à la ligne et tabulation)
    /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u061C\u180E\u115F\u3164]/.test(text)
  )
    return 'Le message contient des caractères invisibles ou de contrôle, non autorisés.';
  // Le texte est contrôlé tel quel ET avec le pseudo remplacé : « {pseudo}.gg/x » ne doit pas devenir un lien à l'envoi.
  const plain = canonical(text);
  const substituted = canonical(text.replaceAll('{pseudo}', 'Membre'));
  const compact = plain.replace(/[\s_*~`|]+/g, ''); // « discord . gg », « d i s c o r d.gg », mise en forme Markdown au milieu d'un mot
  if (
    LINK_PATTERNS.some((re) => re.test(plain) || re.test(substituted)) ||
    LINK_PATTERNS.slice(3, 4).some((re) => re.test(compact)) ||
    /discord\.?gg|discord\.com\/invite|discordapp\.com/.test(compact)
  )
    return 'Le message ne peut contenir aucun lien ni invitation (avec ou sans « https:// ») : les boutons portent les liens du site.';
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
        ...(iconThumbnail(i.siteUrl, MESSAGE_ICON.reminder) ? { thumbnail: iconThumbnail(i.siteUrl, MESSAGE_ICON.reminder) } : {}),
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
