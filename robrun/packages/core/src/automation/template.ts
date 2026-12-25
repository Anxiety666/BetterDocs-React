/**
 * Texte personnalisable d'une automatisation : variables SÛRES (liste fermée, valeurs fournies par le serveur, jamais de donnée de membre,
 * de montant ni de secret). Toute variable inconnue est refusée à l'enregistrement. Le rendu neutralise les mentions et le balisage Discord.
 */
export const TEMPLATE_VARIABLES = {
  site: 'Nom du site',
  automatisation: 'Nom de l’automatisation',
  date: 'Date du jour (heure de Paris)',
  heure: 'Heure (heure de Paris)',
  nombre: 'Nombre d’éléments signalés',
} as const;
export type TemplateVariable = keyof typeof TEMPLATE_VARIABLES;

const VAR = /\{([a-zA-Z_]+)\}/g;
// Motifs de secrets courants (jeton Discord, clé privée, en-tête d'autorisation, affectation de mot de passe) : refusés dans un texte libre.
const SECRET_PATTERNS = [
  /[A-Za-z0-9_-]{23,28}\.[A-Za-z0-9_-]{6,7}\.[A-Za-z0-9_-]{27,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bBearer\s+[A-Za-z0-9._-]{16,}/i,
  /\b(?:password|passwd|secret|token|api[_-]?key)\s*[:=]\s*\S{6,}/i,
];

export type TemplateCheck = { ok: true } | { ok: false; reason: 'unknown_variable' | 'secret' | 'control'; detail?: string };

export function checkTemplate(text: string): TemplateCheck {
  // Caractères de contrôle refusés (le retour à la ligne reste permis).
  if ([...text].some((c) => (c.charCodeAt(0) < 32 && c !== '\n') || c.charCodeAt(0) === 127)) return { ok: false, reason: 'control' };
  for (const m of text.matchAll(VAR)) {
    const name = m[1] ?? '';
    if (!(name in TEMPLATE_VARIABLES)) return { ok: false, reason: 'unknown_variable', detail: name };
  }
  if (SECRET_PATTERNS.some((r) => r.test(text))) return { ok: false, reason: 'secret' };
  return { ok: true };
}

/** Neutralise mentions et balisage dangereux d'une valeur ou d'un texte : jamais @everyone/@here, jamais de mention brute. */
export function neutralize(text: string): string {
  return (
    text
      // Caractères invisibles et de direction retirés AVANT l'ajout du caractère de largeur nulle après « @ ».
      .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '')
      .replace(/[<>]/g, '')
      // Pas de lien masqué « [texte](adresse) » dans un message automatique : les crochets sont affichés tels quels.
      .replace(/[[\]]/g, (c) => `\\${c}`)
      .replace(/@/g, '@​')
  );
}

export function renderTemplate(text: string, vars: Partial<Record<TemplateVariable, string>>, max = 800): string {
  const out = neutralize(text).replace(VAR, (_all, name: string) => neutralize(vars[name as TemplateVariable] ?? ''));
  const chars = [...out];
  return chars.length <= max ? out : `${chars.slice(0, max - 1).join('')}…`;
}
