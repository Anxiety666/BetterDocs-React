/**
 * Univers d'EL ZOBIUM : chacun a sa teinte et son motif, dans une identité commune (rouge profond).
 * Données pures (aucun accès serveur) : utilisées par la coquille, le bandeau de page et la navigation mobile.
 */
export type UniverseId =
  'home' | 'wiki' | 'intel' | 'academy' | 'strategy' | 'live' | 'clan' | 'admin' | 'progress' | 'command' | 'discord';

export interface Universe {
  id: UniverseId;
  /** Nom court affiché au-dessus du titre. */
  label: string;
  /** Une phrase qui dit à quoi sert cet espace (affichée quand la page n'en fournit pas). */
  tagline: string;
}

export const UNIVERSES: Record<UniverseId, Universe> = {
  home: { id: 'home', label: 'Communauté', tagline: 'Le quartier général du clan : opérations, annonces et membres.' },
  wiki: { id: 'wiki', label: 'Encyclopédie', tagline: 'Les connaissances du jeu, sourcées et vérifiées.' },
  intel: { id: 'intel', label: 'ZOBIUM INTELLIGENCE', tagline: 'L’assistant du clan : posez une question, obtenez une réponse sourcée.' },
  academy: { id: 'academy', label: 'ZOBIUM ACADEMY', tagline: 'Des parcours courts pour progresser, de la recrue au commandement.' },
  strategy: { id: 'strategy', label: 'ZOBIUM STRATEGY', tagline: 'Comparez, chiffrez et préparez vos opérations.' },
  live: { id: 'live', label: 'ZOBIUM LIVE', tagline: 'Le jeu en direct : serveurs, joueurs, actualités.' },
  clan: { id: 'clan', label: 'Clan et finances', tagline: 'Les comptes du clan, en toute rigueur.' },
  progress: { id: 'progress', label: 'PROGRESSION', tagline: 'Niveaux, trophées, défis et objectifs : ce que vous accomplissez compte.' },
  command: {
    id: 'command',
    label: 'COMMAND CENTER',
    tagline: 'Opérations, escouades, disponibilités et missions : le clan s’organise ici.',
  },
  discord: {
    id: 'discord',
    label: 'DISCORD CONTROL CENTER',
    tagline: 'Lire les salons du serveur et parler au nom d’El Zobbot, avec chaque action attribuée.',
  },
  admin: { id: 'admin', label: 'Administration', tagline: 'Les réglages du site, du bot et des accès.' },
};

/** Univers d'une page, d'après son adresse. */
export function universeOf(href: string): UniverseId {
  if (href.startsWith('/admin/discord') || href.startsWith('/admin/serveur') || href.startsWith('/admin/autopilot')) return 'discord';
  if (href.startsWith('/admin')) return 'admin';
  if (href.startsWith('/progression')) return 'progress';
  if (href.startsWith('/commandement')) return 'command';
  if (href.startsWith('/encyclopedie')) return 'wiki';
  if (href.startsWith('/zobium-intelligence')) return 'intel';
  if (href.startsWith('/academie')) return 'academy';
  if (href.startsWith('/strategie')) return 'strategy';
  if (href.startsWith('/renseignements') || href.startsWith('/live')) return 'live';
  if (['/finances', '/classement', '/banque', '/corrections', '/sessions'].some((p) => href.startsWith(p))) return 'clan';
  return 'home';
}

export type HeaderVariantId = 'immersive' | 'compact' | 'editorial' | 'functional' | 'contextual';

/** Composition d'en-tête par défaut d'une page (une page peut en choisir une autre via la propriété `variant` de la coquille). */
export function headerVariantOf(href: string): HeaderVariantId {
  if (href.startsWith('/admin')) return 'functional';
  if (['/encyclopedie', '/renseignements'].includes(href)) return 'immersive';
  if (href === '/annonces') return 'editorial';
  if (href === '/profil') return 'contextual';
  return 'compact';
}

/** Illustration d'ambiance d'une page à en-tête compact (ordinateur seulement) ; null = aucune (finances, administration…). */
export type PhotoOnlyScene =
  | 'identity'
  | 'pocket'
  | 'help'
  | 'bank'
  | 'fond-atelier-automation'
  | 'fond-quartier-general'
  | 'fond-operations'
  | 'fond-admin-console'
  | 'fond-discord-centre'
  | 'fond-serveur-manager'
  | 'fond-commandement-nuit'
  | 'fond-live-alerte'
  | 'fond-progression-active'
  | 'fond-autopilot';
export function sceneOf(href: string): UniverseId | 'ops' | PhotoOnlyScene | null {
  if (href.startsWith('/operations')) return 'fond-operations';
  // Administration (13.7) : fonds originaux par domaine ; le reste de l'administration garde le fond du quartier général.
  if (href.startsWith('/admin/serveur')) return 'fond-serveur-manager';
  if (href.startsWith('/admin/autopilot')) return 'fond-autopilot';
  if (href.startsWith('/admin/discord')) return 'fond-discord-centre';
  if (href.startsWith('/admin/automatisation') || href.startsWith('/admin/rappels')) return 'fond-atelier-automation';
  if (href.startsWith('/admin/commandement') || href.startsWith('/admin/operations') || href.startsWith('/admin/depart-collectif'))
    return 'fond-commandement-nuit';
  if (href.startsWith('/admin/veille') || href.startsWith('/admin/sante') || href.startsWith('/admin/bot')) return 'fond-live-alerte';
  if (href.startsWith('/admin/progression') || href.startsWith('/admin/identite') || href.startsWith('/admin/academie'))
    return 'fond-progression-active';
  if (href.startsWith('/admin')) return 'fond-admin-console';
  // Catalogue complémentaire 13.6.1 : pages qui n'avaient aucune illustration (atelier, En partie, aide, finances et banque).
  if (href.startsWith('/profil/atelier')) return 'identity';
  if (href.startsWith('/en-partie')) return 'pocket';
  if (href.startsWith('/notifications')) return 'pocket';
  if (href.startsWith('/aide')) return 'help';
  if (href.startsWith('/banque') || href.startsWith('/finances')) return 'bank';
  const u = universeOf(href);
  return u === 'command' || u === 'academy' || u === 'strategy' || u === 'live' || u === 'intel' || u === 'progress' ? u : null;
}
