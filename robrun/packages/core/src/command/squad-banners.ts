/**
 * Bannières d'escouade (phase 13.6.1) : seize illustrations ORIGINALES (8 en 13.6.1, 8 en 13.7) (jamais des images du jeu). Pur cosmétique : une bannière ne donne
 * aucun droit du site ni aucun rôle Discord. L'identifiant est aussi celui de l'icône premium (`/icons/<id>-*.webp`).
 */
export const SQUAD_BANNERS = [
  { key: 'escouade-braise', label: 'Braise', hint: 'Rouge, flamme' },
  { key: 'escouade-acier', label: 'Acier', hint: 'Gris, chevrons' },
  { key: 'escouade-sauge', label: 'Sauge', hint: 'Vert, boussole' },
  { key: 'escouade-azur', label: 'Azur', hint: 'Bleu, phare' },
  { key: 'escouade-ambre', label: 'Ambre', hint: 'Jaune, soleil levant' },
  { key: 'escouade-orchidee', label: 'Orchidée', hint: 'Violet, lune' },
  { key: 'escouade-lagon', label: 'Lagon', hint: 'Turquoise, chevrons' },
  { key: 'escouade-or-ancien', label: 'Or ancien', hint: 'Noir et or, étoile' },
  { key: 'banniere-aigle', label: 'Aigle', hint: 'Bleu nuit, aigle doré' },
  { key: 'banniere-ancre', label: 'Ancre', hint: 'Bleu marine, ancre' },
  { key: 'banniere-boussole', label: 'Boussole', hint: 'Vert kaki, rose des vents' },
  { key: 'banniere-eclair', label: 'Éclair', hint: 'Noir, éclair jaune' },
  { key: 'banniere-faucille', label: 'Faucille', hint: 'Ocre, faucille et épis' },
  { key: 'banniere-loup', label: 'Loup', hint: 'Gris, tête de loup' },
  { key: 'banniere-serpent', label: 'Serpent', hint: 'Vert sombre, anneau' },
  { key: 'banniere-tour', label: 'Tour', hint: 'Gris clair, tour de guet' },
] as const;

export const SQUAD_BANNER_KEYS: readonly string[] = SQUAD_BANNERS.map((b) => b.key);
export const DEFAULT_SQUAD_BANNER = 'banniere-escouade';

export function isSquadBannerKey(v: unknown): v is string {
  return typeof v === 'string' && SQUAD_BANNER_KEYS.includes(v);
}

/** Bannière affichée : la clé enregistrée si elle est valide, sinon l'icône par défaut (une clé retirée du catalogue ne casse rien). */
export function squadBannerIcon(key: string | null | undefined): string {
  return isSquadBannerKey(key) ? key : DEFAULT_SQUAD_BANNER;
}
