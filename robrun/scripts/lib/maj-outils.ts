/**
 * Outils PURS (testés) des scripts de mise à jour Windows :
 *  - `redact` : masque secrets, identifiants et chemins personnels d'un texte avant de le mettre dans un rapport de diagnostic ;
 *  - `classifyMigrationSql` : dit si une migration SQL peut être « ignorée » par l'ancien code (additive) ou non (retour arrière risqué).
 */

const SHA40 = /^[0-9a-f]{40}$/i;

export function redact(text: string): string {
  let t = text;
  // Adresses de base de données ou d'API avec identifiants : on garde l'hôte, jamais le mot de passe.
  t = t.replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/:@]+(?::[^\s@]*)?@/gi, '$1***:***@');
  // Variables sensibles affichées « NOM=valeur » : valeur masquée.
  t = t.replace(
    /\b([A-Z][A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|PASSPHRASE|KEY|URL|PASS)[A-Z0-9_]*)\s*[=:]\s*\S+/g,
    (_m, name: string) => `${name}=<masqué>`,
  );
  // En-têtes d'autorisation et jetons « Bearer ».
  t = t.replace(/\b(Authorization|Bearer|Bot)\s*[:=]?\s*[A-Za-z0-9._~+/=-]{8,}/gi, '$1 <masqué>');
  // Jeton de bot Discord (trois segments séparés par des points).
  t = t.replace(/[A-Za-z0-9_-]{23,28}\.[A-Za-z0-9_-]{6,7}\.[A-Za-z0-9_-]{27,}/g, '<jeton-masqué>');
  // Identifiants Discord (snowflakes).
  t = t.replace(/\b\d{17,20}\b/g, '<id>');
  // Adresses e-mail.
  t = t.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '<e-mail>');
  // Longues chaînes opaques (clés, empreintes) — sauf un commit Git de 40 caractères hexadécimaux.
  t = t.replace(/\b[A-Za-z0-9+/_-]{40,}={0,2}/g, (m) => (SHA40.test(m) ? m : '<secret-masqué>'));
  // Dossiers personnels Windows et Linux.
  t = t.replace(/([A-Za-z]:\\Users\\)[^\\\s"']+/gi, '$1<utilisateur>');
  t = t.replace(/(\/home\/|\/Users\/)[^/\s"']+/g, '$1<utilisateur>');
  return t;
}

export interface MigrationVerdict {
  /** Modifications que l'ancien code ne supporte probablement pas. */
  blocking: string[];
  /** Modifications à connaître (l'ancien code les ignore ou échoue de façon sûre). */
  warnings: string[];
}

const BLOCKING: [RegExp, string][] = [
  [/\bDROP\s+TABLE\b/i, 'suppression d’une table'],
  [/\bDROP\s+COLUMN\b/i, 'suppression d’une colonne'],
  [/\bALTER\s+TABLE\b[^;]*\bRENAME\b/i, 'renommage de table ou de colonne'],
  [/\bALTER\s+COLUMN\b[^;]*\bSET\s+NOT\s+NULL\b/i, 'colonne devenue obligatoire'],
  [/\bALTER\s+COLUMN\b[^;]*\bTYPE\b/i, 'changement de type de colonne'],
];
const WARNING: [RegExp, string][] = [
  [/\bDROP\s+FUNCTION\b/i, 'remplacement d’une fonction SQL (l’ancien code échoue de façon sûre)'],
  [/\bDROP\s+(?:TRIGGER|CONSTRAINT|INDEX|POLICY)\b/i, 'suppression d’une contrainte, d’un index ou d’un déclencheur'],
  [/\bREVOKE\b(?![^;]*\bFROM\s+PUBLIC\b)/i, 'retrait de droits PostgreSQL'],
  [/\bALTER\s+TABLE\b[^;]*\bADD\s+CONSTRAINT\b/i, 'nouvelle contrainte (peut refuser d’anciennes écritures)'],
];

/** Ignore les commentaires SQL (`-- …`) pour ne pas classer un texte d'explication. */
export function classifyMigrationSql(sql: string): MigrationVerdict {
  const code = sql
    .split('\n')
    .map((l) => l.replace(/--.*$/, ''))
    .join('\n');
  return {
    blocking: BLOCKING.filter(([re]) => re.test(code)).map(([, label]) => label),
    warnings: WARNING.filter(([re]) => re.test(code)).map(([, label]) => label),
  };
}
