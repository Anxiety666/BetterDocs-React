/**
 * Rapport de diagnostic ANONYMISÉ, à joindre à une demande d'aide (lecture seule) :
 *
 *   npm run diagnostic            # écrit diagnostics/diagnostic-<date>.txt
 *
 * Contient : versions (site/bot, Node, système), état Git (commit, branche, fichiers modifiés : nombre seulement), migrations
 * appliquées, noms des variables d'environnement RENSEIGNÉES (jamais leurs valeurs), derniers journaux de mise à jour. Tout le texte
 * passe par `redact` (identifiants de base, jetons, identifiants Discord, e-mails, dossiers personnels masqués).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { arch, platform, release } from 'node:os';
import { join, resolve } from 'node:path';
import { currentCommit } from '@robrun/core';
import { ROBRUN_VERSION } from '@robrun/core';
import { redact } from './lib/maj-outils';

const racine = resolve(__dirname, '..');
const sorties: string[] = [];
const ajoute = (t: string): void => void sorties.push(t);

function essaie(cmd: string, args: string[]): string {
  try {
    return execFileSync(cmd, args, { cwd: racine, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 20_000 }).trim();
  } catch (e) {
    return `(indisponible : ${e instanceof Error ? e.message.split('\n')[0] : 'erreur'})`;
  }
}

ajoute(`== Diagnostic ROB RUN — ${new Date().toISOString()}`);
ajoute(`Version applicative : ${ROBRUN_VERSION}`);
ajoute(`Commit : ${currentCommit(racine) ?? 'inconnu'}`);
ajoute(`Node : ${process.version} · système : ${platform()} ${release()} ${arch()}`);
ajoute(`Branche : ${essaie('git', ['rev-parse', '--abbrev-ref', 'HEAD'])}`);
const modifies = essaie('git', ['status', '--porcelain', '--untracked-files=no']);
ajoute(`Fichiers suivis modifiés : ${modifies.length === 0 ? 0 : modifies.split('\n').length}`);

const migrations = readdirSync(join(racine, 'packages/db/prisma/migrations'))
  .filter((n) => /^\d{14}_/.test(n))
  .sort();
ajoute(`Migrations dans le code : ${migrations.length} (dernière : ${migrations[migrations.length - 1] ?? 'aucune'})`);

const noms = Object.keys(process.env).filter((k) =>
  /^(DATABASE|BOT_DATABASE|BACKUP|DISCORD|ADMIN|SESSION|CSRF|PRIVACY|LLM|ASSISTANT|SITE|NEXT_PUBLIC|TRUST|LEGAL)/.test(k),
);
ajoute(`Variables d'environnement renseignées (noms seulement) : ${noms.sort().join(', ') || 'aucune visible dans ce processus'}`);

const dossierLogs = join(racine, 'mise-a-jour-logs');
if (existsSync(dossierLogs)) {
  const fichiers = readdirSync(dossierLogs)
    .filter((f) => f.endsWith('.log') || f.endsWith('.txt'))
    .sort()
    .slice(-3);
  for (const f of fichiers) {
    const lignes = readFileSync(join(dossierLogs, f), 'utf8').split('\n').slice(-60).join('\n');
    ajoute(`\n-- ${f} (60 dernières lignes)\n${lignes}`);
  }
}

const dossierSortie = join(racine, 'diagnostics');
mkdirSync(dossierSortie, { recursive: true });
const fichier = join(dossierSortie, `diagnostic-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`);
writeFileSync(fichier, `${redact(sorties.join('\n'))}\n`, 'utf8');
process.stdout.write(`Rapport anonymisé écrit : ${fichier}\nRelisez-le, puis joignez-le à votre demande (il ne contient aucun secret).\n`);
