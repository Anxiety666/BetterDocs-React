import type { CheckGroup, CheckResult } from './types';

const SYMBOL = { ok: '✔', warn: '⚠', fail: '✘', skip: '–' } as const;
const GROUP_ORDER: CheckGroup[] = ['Configuration', 'Base de données', 'Discord', 'Site web'];

export interface Summary {
  ok: number;
  warn: number;
  fail: number;
  skip: number;
}

export function summarize(results: readonly CheckResult[]): Summary {
  const s: Summary = { ok: 0, warn: 0, fail: 0, skip: 0 };
  for (const r of results) s[r.status] += 1;
  return s;
}

/** Code de sortie du programme : 0 si aucune erreur bloquante (les avertissements ne bloquent pas). */
export function exitCode(results: readonly CheckResult[]): number {
  return results.some((r) => r.status === 'fail') ? 1 : 0;
}

/** Rendu texte lisible (français). Ne contient que ce que les contrôles ont déjà épuré : aucun secret. */
export function formatReport(results: readonly CheckResult[]): string {
  const lines: string[] = [
    'ROB RUN — diagnostic de mise en service',
    'Les secrets (jetons, mots de passe) ne sont jamais affichés par cette commande.',
    '',
  ];
  for (const group of GROUP_ORDER) {
    const inGroup = results.filter((r) => r.group === group);
    if (inGroup.length === 0) continue;
    lines.push(`── ${group} ${'─'.repeat(Math.max(2, 50 - group.length))}`);
    for (const r of inGroup) {
      lines.push(`  ${SYMBOL[r.status]} ${r.title} — ${r.detail}`);
      if (r.hint && r.status !== 'ok') lines.push(`      → ${r.hint}`);
    }
    lines.push('');
  }
  const s = summarize(results);
  lines.push(`Résultat : ${s.ok} réussi(s), ${s.warn} avertissement(s), ${s.fail} erreur(s)${s.skip ? `, ${s.skip} ignoré(s)` : ''}.`);
  if (s.fail > 0) lines.push('Corrigez d’abord les ✘ (de haut en bas), puis relancez : npm run doctor');
  else if (s.warn > 0) lines.push('Aucune erreur bloquante. Les ⚠ sont des recommandations.');
  else lines.push('Tout est en ordre : vous pouvez lancer le site et le bot.');
  return lines.join('\n');
}
