import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * PowerShell n'est pas disponible en CI Linux : ces tests lisent les scripts comme du texte et verrouillent leurs
 * garanties de sécurité (ils ne remplacent PAS un essai sur un vrai Windows, dit honnêtement dans les guides).
 */
const dossier = join(__dirname, '../../../scripts');
const lire = (nom: string) => readFileSync(join(dossier, nom), 'utf8');

describe('mettre-a-jour.ps1 — mode -VerifierSeulement', () => {
  const s = lire('mettre-a-jour.ps1');
  const debut = s.indexOf('if ($VerifierSeulement) {');
  const fin = s.indexOf('exit 0', debut);
  const avantBloc = s.slice(0, debut);
  const bloc = s.slice(debut, fin);

  it('quitte avant toute étape qui écrit', () => {
    expect(debut).toBeGreaterThan(0);
    expect(fin).toBeGreaterThan(debut);
    // La sortie vient AVANT la sauvegarde (étape 2) et toutes les suivantes.
    expect(s.indexOf("Write-Etape '2/8")).toBeGreaterThan(fin);
  });

  it('n’écrit rien avant ni dans le bloc de contrôle', () => {
    const interdits = [
      /&\s*git\s+(fetch|checkout|tag|pull|reset|clean|stash|merge)\b/,
      /&\s*npm\s+(ci|install)\b/,
      /&\s*npm\s+run\s+(--silent\s+)?(backup|db:migrate:(safe|deploy)|dev:)/,
      /New-Item|Set-Content|Out-File|Add-Content|Remove-Item|Copy-Item|Move-Item/,
      /Start-Process|Stop-Process/,
      /&\s*docker\s+compose[^\n]*\b(up|exec|cp|down)\b/,
    ];
    for (const re of interdits) {
      expect(avantBloc, String(re)).not.toMatch(re);
      expect(bloc, String(re)).not.toMatch(re);
    }
  });

  it('ne lit que des informations (version distante, état des migrations)', () => {
    expect(bloc).toContain('git ls-remote');
    expect(bloc).toContain('db:migrate:status');
  });
});

describe('revenir-version.ps1 — retour forcé', () => {
  const s = lire('revenir-version.ps1');

  it('affiche un avertissement explicite et exige une phrase exacte contenant la version', () => {
    expect(s).toContain('RETOUR FORCÉ');
    expect(s).toContain('INCOMPATIBLE');
    expect(s).toMatch(/FORCER LE RETOUR \$\(\$sha\.Substring\(0, 7\)\)/);
    expect(s).toContain('Read-Host');
    // Comparaison sensible à la casse.
    expect(s).toContain('-cne $phrase');
  });

  it('refuse en session non interactive et exige une sauvegarde fraîche avant de forcer', () => {
    expect(s).toContain('UserInteractive');
    const iForcer = s.indexOf('Read-Host');
    const iBackup = s.indexOf('npm run --silent backup');
    const iCheckout = s.indexOf('git checkout --detach');
    expect(iForcer).toBeGreaterThan(0);
    expect(iBackup).toBeGreaterThan(iForcer);
    expect(iCheckout).toBeGreaterThan(iBackup);
  });

  it('sans -Forcer, une incompatibilité arrête le retour avant tout changement de code', () => {
    const iRefus = s.indexOf('if (-not $Forcer)');
    expect(iRefus).toBeGreaterThan(0);
    expect(s.indexOf('git checkout --detach')).toBeGreaterThan(iRefus);
  });
});

describe('encodage des scripts PowerShell', () => {
  it.each(['mettre-a-jour.ps1', 'revenir-version.ps1', 'demarrer.ps1'])(
    '%s : UTF-8 avec BOM (accents corrects sous Windows PowerShell 5)',
    (nom) => {
      const b = readFileSync(join(dossier, nom));
      expect([b[0], b[1], b[2]]).toEqual([0xef, 0xbb, 0xbf]);
    },
  );
});

describe('lanceurs à double-clic (.cmd)', () => {
  const racine = join(__dirname, '../../..');
  it('verifier-avant-mise-a-jour.cmd lance le script en lecture seule, sans autre option modifiante', () => {
    const c = readFileSync(join(racine, 'verifier-avant-mise-a-jour.cmd'), 'utf8');
    expect(c).toContain('mettre-a-jour.ps1" -VerifierSeulement');
    expect(c).not.toMatch(/-Forcer|-Commit|-Branche/);
  });
  it('mettre-a-jour.cmd et revenir-version.cmd n’activent jamais -Forcer d’eux-mêmes', () => {
    for (const nom of ['mettre-a-jour.cmd', 'revenir-version.cmd']) {
      expect(readFileSync(join(racine, nom), 'utf8')).not.toMatch(/-Forcer(?!\s*$)/m);
      expect(readFileSync(join(racine, nom), 'utf8')).not.toContain(' -Forcer ');
    }
  });
});
