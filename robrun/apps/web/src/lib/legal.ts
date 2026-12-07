/**
 * Informations juridiques de l'éditeur, lues dans l'environnement (jamais inventées ni codées en dur) :
 *  - LEGAL_PUBLISHER_NAME : nom de la personne ou de l'organisation responsable du site et du bot ;
 *  - LEGAL_CONTACT_EMAIL  : adresse de contact pour les demandes (accès, rectification, suppression) et la sécurité.
 * Non renseignées (ou invalides), les pages publiques l'indiquent explicitement au lieu d'afficher une valeur fictive.
 */
export const LEGAL_UPDATED = '7 décembre 2026';

export interface LegalInfo {
  publisher: string | null;
  email: string | null;
}

const EMAIL = /^[^\s@<>()"',;:\\]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;

export function readLegalInfo(env: Record<string, string | undefined> = process.env): LegalInfo {
  const publisher = (env.LEGAL_PUBLISHER_NAME?.trim().slice(0, 120) ?? '') || null;
  const email = env.LEGAL_CONTACT_EMAIL?.trim() ?? '';
  return { publisher, email: EMAIL.test(email) ? email : null };
}
