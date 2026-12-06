/**
 * Nettoyage d'un message d'erreur AVANT toute écriture en base ou affichage : jamais de jeton, d'URL (donc de chaîne de
 * connexion ou de webhook), de mot de passe ni de chemin local. Les valeurs secrètes connues peuvent être fournies pour être
 * retirées à l'identique. Le résultat est court : il sert à diagnostiquer, pas à journaliser une trace complète.
 */
export const MAX_ERROR_LENGTH = 240;

const PATTERNS: readonly [RegExp, string][] = [
  [/\b[a-z][a-z0-9+.-]*:\/\/[^\s'"<>]*/gi, '[url]'],
  [/\b(?:Bearer|Bot|Basic)\s+[\w.~+/=-]+/gi, '[jeton]'],
  [/[\w-]{20,}\.[\w-]{5,}\.[\w-]{20,}/g, '[jeton]'],
  [/\b(?:password|passwd|pwd|secret|token|authorization|api[_-]?key|client[_-]?secret)\b\s*[=:]\s*\S+/gi, '[secret]'],
  [/\b[A-Za-z0-9_\-+/=]{32,}\b/g, '[secret]'],
  [/[A-Za-z]:\\(?:[^\s\\]+\\)+[^\s\\]*/g, '[chemin]'],
  [/(?:\/(?:home|Users|root|var|app|usr|opt|tmp)\/[^\s:)]+)/g, '[chemin]'],
];

// eslint-disable-next-line no-control-regex -- l'objet de ce motif est de retirer les caractères de contrôle
const CONTROL = /[\u0000-\u001F\u007F]+/g;

export function sanitizeErrorMessage(err: unknown, secrets: readonly string[] = []): string {
  let text: string;
  if (err instanceof Error) text = `${err.name}: ${err.message}`;
  else if (typeof err === 'string') text = err;
  else text = 'Erreur inconnue';

  for (const secret of secrets) {
    if (secret.length >= 6) text = text.split(secret).join('[secret]');
  }
  for (const [pattern, replacement] of PATTERNS) text = text.replace(pattern, replacement);
  text = text.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();
  if (!text) text = 'Erreur inconnue';
  return text.length > MAX_ERROR_LENGTH ? `${text.slice(0, MAX_ERROR_LENGTH - 1)}…` : text;
}
