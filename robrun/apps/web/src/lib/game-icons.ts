import manifest from './game-icons.manifest.json';

/** Tailles WebP prévues par le catalogue (`tools/imagegen/icons-catalogue.json`). */
export const ICON_SIZES = [32, 48, 64, 96, 128, 256, 512] as const;
export type IconSize = (typeof ICON_SIZES)[number];

const AVAILABLE = new Set<string>(manifest.available);
const ID = /^[a-z0-9][a-z0-9-]{0,60}$/;

/** Plus petite taille disponible au moins égale à la demande (jamais d'agrandissement visible). */
export function nearestIconSize(px: number): IconSize {
  return ICON_SIZES.find((s) => s >= px) ?? 512;
}

/** Chemin public de l'icône, ou null si elle n'a pas (encore) été générée : l'appelant n'affiche alors rien. */
export function iconSrc(id: string, px: number): string | null {
  if (!ID.test(id) || !AVAILABLE.has(id)) return null;
  return `/icons/${id}-${nearestIconSize(px)}.webp`;
}

/** Icône de catégorie d'objet pour une source de réponse de l'assistant (identifiants du catalogue ; absents = rien). */
export const KIND_ICON: Record<string, string> = {
  WEAPON: 'cat-armes',
  VEHICLE: 'cat-vehicules',
  GUIDE: 'cat-guides',
  ITEM: 'cat-objets',
};
