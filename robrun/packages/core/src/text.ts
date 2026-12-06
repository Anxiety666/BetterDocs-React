/**
 * Nettoyage des textes saisis par les utilisateurs (profils, annonces, réglages). Les textes sont toujours AFFICHÉS comme du
 * texte (React échappe tout) : aucun HTML n'est interprété ; ce nettoyage retire en plus les caractères de contrôle et
 * invisibles qui servent à tromper l'œil (usurpation de pseudo, texte inversé).
 */

// Contrôles C0/C1 (sauf tabulation/retour à la ligne gérés à part), espaces/marques invisibles, surcharges bidirectionnelles.
const FORBIDDEN = new RegExp(
  // eslint-disable-next-line no-control-regex -- l'objet de ce motif est justement de repérer les caractères de contrôle
  '[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F-\\u009F\\u00AD\\u200B-\\u200F\\u2028\\u2029\\u202A-\\u202E\\u2060-\\u206F\\uFEFF\\uFFF9-\\uFFFC]',
  'g',
);

export interface CleanTextOptions {
  multiline?: boolean;
}

/** Normalise (NFC), retire les caractères interdits, uniformise les fins de ligne, rogne. */
export function cleanText(value: string, opts: CleanTextOptions = {}): string {
  let v = value.normalize('NFC').replace(/\r\n?/g, '\n').replace(FORBIDDEN, '');
  if (opts.multiline) {
    v = v.replace(/[^\S\n]+$/gm, '').replace(/\n{4,}/g, '\n\n\n');
  } else {
    v = v.replace(/\s+/g, ' ');
  }
  return v.trim();
}

/** Vrai si le texte contenait des caractères interdits (refus plutôt que nettoyage silencieux pour les identifiants). */
export function hasForbiddenChars(value: string): boolean {
  FORBIDDEN.lastIndex = 0;
  return FORBIDDEN.test(value);
}
