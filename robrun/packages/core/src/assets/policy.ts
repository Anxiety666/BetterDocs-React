/**
 * Règles d'affichage des ressources graphiques du jeu (phase 13.2.3). Les images du jeu appartiennent à leur éditeur : par défaut AUCUNE image n'est
 * affichée. Une image n'est servie que si le catalogue central la déclare VALIDÉE, sous licence VÉRIFIÉE, stockée localement avec son empreinte.
 * Jamais d'URL externe (pas de hotlinking), jamais d'URL produite par un modèle de langage.
 */
export const IMAGE_STATUSES = ['MISSING', 'PROPOSED', 'VALIDATED', 'REJECTED'] as const;
export const LICENSE_STATUSES = ['UNVERIFIED', 'VERIFIED', 'REFUSED'] as const;
export const AVAILABILITIES = ['AVAILABLE', 'SOURCE_UNAVAILABLE', 'OBSOLETE'] as const;
export type ImageStatus = (typeof IMAGE_STATUSES)[number];
export type LicenseStatus = (typeof LICENSE_STATUSES)[number];
export type Availability = (typeof AVAILABILITIES)[number];

/** Chemin local servi par le site : même motif que la contrainte de la base. */
const LOCAL_PATH = /^\/game-assets\/[a-z0-9][a-z0-9._/-]{0,160}\.(webp|avif|png)$/;
const SHA256 = /^[a-f0-9]{64}$/;

export function isSafeAssetPath(path: unknown): path is string {
  return typeof path === 'string' && LOCAL_PATH.test(path) && !path.includes('..') && !path.includes('//');
}

export interface AssetImageFields {
  imageStatus: string;
  licenseStatus: string;
  imagePath: string | null;
  imageSha256: string | null;
  license: string | null;
  availability?: string;
}

/** `true` seulement si l'image peut être affichée sans doute sur les droits. */
export function isImageDisplayable(a: AssetImageFields): boolean {
  return (
    a.imageStatus === 'VALIDATED' &&
    a.licenseStatus === 'VERIFIED' &&
    !!a.license &&
    isSafeAssetPath(a.imagePath) &&
    typeof a.imageSha256 === 'string' &&
    SHA256.test(a.imageSha256) &&
    a.availability !== 'OBSOLETE'
  );
}

/** Chemin de l'image affichable, ou `null` (le composant affiche alors un emplacement neutre). Les largeurs dérivées portent le suffixe `-<n>.webp`. */
export function displayableImagePath(a: AssetImageFields): string | null {
  return isImageDisplayable(a) ? a.imagePath : null;
}

/** Variante redimensionnée : `/game-assets/x/arme.webp` → `/game-assets/x/arme-128.webp`. */
export function imageVariantPath(path: string, width: number): string {
  return path.replace(/\.(webp|avif|png)$/, `-${width}.$1`);
}

export const ASSET_SIZES = [48, 96, 192, 384] as const;
