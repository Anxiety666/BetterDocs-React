/**
 * Masquage de ce qui ne doit JAMAIS quitter le serveur vers un fournisseur : adresses, mentions et identifiants Discord, URL à jeton,
 * suites ressemblant à un secret. Le masquage est volontairement gourmand (mieux vaut perdre un mot qu'envoyer un secret).
 */
const RULES: [RegExp, string][] = [
  [/<@[!&]?\d{15,25}>|<#\d{15,25}>/g, '[mention]'],
  [/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g, '[courriel]'],
  [/https?:\/\/\S+/gi, '[lien]'],
  [/\b(?:sk|pk|gsk|xox[abpr]|ghp|glpat|AKIA|AIza)[-_A-Za-z0-9]{16,}\b/g, '[secret]'],
  [/\b[A-Za-z0-9_-]{32,}\b/g, '[secret]'],
  [/\b\d{15,20}\b/g, '[identifiant]'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[adresse]'],
];

export function redact(text: string): { text: string; count: number } {
  let count = 0;
  let out = text;
  for (const [re, rep] of RULES) {
    out = out.replace(re, () => {
      count += 1;
      return rep;
    });
  }
  return { text: out, count };
}
