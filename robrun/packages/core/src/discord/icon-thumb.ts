/**
 * Vignette d'icône premium pour un message Discord (phase 13.6.1). Les icônes sont des illustrations ORIGINALES générées par IA
 * (jamais des images du jeu), publiques sous `/icons/<id>-<taille>.webp`. Discord ne charge que de l'https : toute autre adresse,
 * ou une adresse avec identifiants/requête/fragment, ne donne AUCUNE vignette (le message reste identique à l'ancien).
 */
export function iconThumbnail(siteUrl: string | null | undefined, iconId: string, size: 64 | 96 | 128 = 128): { url: string } | null {
  if (!siteUrl || !/^[a-z0-9][a-z0-9-]{0,60}$/u.test(iconId)) return null;
  let base: URL;
  try {
    base = new URL(siteUrl);
  } catch {
    return null;
  }
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) return null;
  return { url: `${base.origin}${base.pathname.replace(/\/+$/u, '')}/icons/${iconId}-${size}.webp` };
}

/**
 * Bannière illustrée d'un message (phase 13.6.1, catalogue complémentaire) : `/scenes/discord-<nom>.webp`, 1024×427, illustrations
 * ORIGINALES. Mêmes garde-fous que les vignettes : https seulement, sans identifiants/requête/fragment, nom validé ; sinon AUCUNE
 * image et le message reste identique à l'ancien.
 */
export const DISCORD_BANNERS = [
  'depart',
  'operation',
  'niveau',
  'saison',
  'rapport',
  'accueil',
  // Phase 13.7 : fichiers `/scenes/disc-<nom>.webp`.
  'aide',
  'carte-profil',
  'classement',
  'objectif-atteint',
  'rapport-hebdo',
  'rapport-mensuel',
  'recompense',
  'saison-close',
  'saison-ouverte',
  // Phase 13.7.5 : bannières du SERVER MANAGER (`/scenes/disc-<nom>.webp`).
  'tickets',
  'recrutement',
  'reglement',
  'vocal',
  // Phase 13.7.7 : bannières SMART AUTOPILOT (`/scenes/disc-<nom>.webp`).
  'etat-bot',
  'alertes',
  'bilans',
  'classements',
  'sondages',
] as const;
/** Bannières de la phase 13.7 : préfixe de fichier `disc-` (les six historiques gardent `discord-`). */
const BANNERS_137: ReadonlySet<string> = new Set([
  'aide',
  'carte-profil',
  'classement',
  'objectif-atteint',
  'rapport-hebdo',
  'rapport-mensuel',
  'recompense',
  'saison-close',
  'saison-ouverte',
  'tickets',
  'recrutement',
  'reglement',
  'vocal',
  'etat-bot',
  'alertes',
  'bilans',
  'classements',
  'sondages',
]);
export type DiscordBanner = (typeof DISCORD_BANNERS)[number];
export function bannerImage(siteUrl: string | null | undefined, name: DiscordBanner): { url: string } | null {
  if (!siteUrl || !(DISCORD_BANNERS as readonly string[]).includes(name)) return null;
  let base: URL;
  try {
    base = new URL(siteUrl);
  } catch {
    return null;
  }
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) return null;
  return { url: `${base.origin}${base.pathname.replace(/\/+$/u, '')}/scenes/${BANNERS_137.has(name) ? 'disc' : 'discord'}-${name}.webp` };
}

/** Icône d'un groupe d'automatisations (réutilise les icônes d'univers existantes : aucune génération). */
export const AUTOMATION_GROUP_ICON: Record<'finance' | 'members' | 'events' | 'game' | 'tech', string> = {
  finance: 'univers-banque',
  members: 'univers-qg',
  events: 'cc-operations',
  game: 'univers-live',
  tech: 'univers-intelligence',
};

/** Vignettes des autres messages du cœur. */
export const MESSAGE_ICON = {
  event: 'cc-operations',
  departure: 'notif-depart',
  financeNotification: 'univers-banque',
  announcement: 'notif-cloche',
  reminder: 'notif-rappel',
} as const;
