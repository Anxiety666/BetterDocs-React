<#
.SYNOPSIS
  Met à jour VOTRE installation Windows existante (même .env, même base) vers le dernier commit validé, avec sauvegarde
  préalable, migrations sécurisées, redémarrage du site et du bot, vérification automatique et retour arrière possible.

.DESCRIPTION
  PRUDENT par construction :
    - ne crée, n'écrase et n'affiche JAMAIS le fichier .env (aucune configuration à refaire) ;
    - ne supprime aucune donnée : jamais « down -v », jamais « migrate reset » ; seules les migrations MANQUANTES sont
      appliquées, après une sauvegarde vérifiée ;
    - refuse de continuer si des fichiers du dépôt ont été modifiés à la main (rien n'est jeté) ;
    - mémorise la version actuelle (commit + étiquette Git) pour permettre le retour : scripts\revenir-version.ps1.
  À lancer depuis le dossier robrun :  .\scripts\mettre-a-jour.ps1   (ou double-clic sur mettre-a-jour.cmd)

.PARAMETER Branche
  Branche à suivre (défaut : claude/robrun-phase1-infra-auth-ex6u8m, celle des versions validées).

.PARAMETER Commit
  Commit précis à installer (défaut : la pointe de la branche).

.PARAMETER VerifierSeulement
  Contrôles en LECTURE SEULE : aucune sauvegarde, aucun fichier, aucune version, aucune migration, aucun redémarrage.

.PARAMETER SansRedemarrage
  Met à jour le code et la base mais ne touche pas aux fenêtres site/bot.
#>
[CmdletBinding()]
param(
  [string]$Branche = 'claude/robrun-phase1-infra-auth-ex6u8m',
  [string]$Commit = '',
  [switch]$VerifierSeulement,
  [switch]$SansRedemarrage
)

$ErrorActionPreference = 'Continue'
Set-StrictMode -Version 2.0

$Racine = Split-Path -Parent $PSScriptRoot
$FichierEnv = Join-Path $Racine '.env'
$DossierJournal = Join-Path $Racine 'mise-a-jour-logs'
$FichierPrecedent = Join-Path $DossierJournal 'version-precedente.txt'
$ComposeDev = 'docker-compose.dev.yml'
$UrlSite = 'http://localhost:3000'

function Write-Etape([string]$Texte) { Write-Host ''; Write-Host "== $Texte" -ForegroundColor Cyan }
function Write-Ok([string]$Texte) { Write-Host "  [OK]      $Texte" -ForegroundColor Green }
function Write-Attention([string]$Texte) { Write-Host "  [ATTENTION] $Texte" -ForegroundColor Yellow }
function Write-Info([string]$Texte) { Write-Host "  $Texte" }

function Stop-Erreur([string]$Probleme, [string]$Action) {
  Write-Host ''
  Write-Host "  [ERREUR]  $Probleme" -ForegroundColor Red
  if ($Action) { Write-Host "            -> $Action" -ForegroundColor Red }
  Write-Host ''
  Write-Host '  Aucune donnée n''a été supprimée. Pour revenir à la version précédente : .\scripts\revenir-version.ps1' -ForegroundColor Red
  Write-Host '  Pour demander de l''aide : npm run diagnostic (crée un rapport ANONYMISÉ dans le dossier diagnostics, sans mot de passe ni jeton).' -ForegroundColor Red
  exit 1
}

function Test-Commande([string]$Nom) { return [bool](Get-Command $Nom -ErrorAction SilentlyContinue) }

Set-Location $Racine
Write-Host ''
Write-Host 'EL ZOBIUM - mise à jour de votre installation' -ForegroundColor White
Write-Host 'Votre configuration (.env) et votre base de données sont conservées.' -ForegroundColor White

# ---------------------------------------------------------------------------------------------------------------------
Write-Etape '1/8  Prérequis'
foreach ($c in @('git', 'node', 'npm')) {
  if (-not (Test-Commande $c)) { Stop-Erreur "« $c » est introuvable." "Installez-le (Git pour Windows, Node.js 22) puis rouvrez ce terminal." }
}
if (-not (Test-Path $FichierEnv)) { Stop-Erreur 'Le fichier .env est introuvable dans le dossier robrun.' 'Lancez ce script depuis le dossier robrun de votre installation actuelle.' }
Write-Ok 'git, node, npm et .env présents (le contenu de .env n''est jamais lu à l''écran)'

# Lecture SEULE des noms de variables renseignées (jamais une valeur affichée).
$noms = @{}
foreach ($l in Get-Content $FichierEnv -ErrorAction SilentlyContinue) {
  if ($l -match '^\s*([A-Z0-9_]+)\s*=\s*(.*)$') { $noms[$Matches[1]] = ($Matches[2].Trim().Trim('"').Length -gt 0) }
}
$cleSauvegarde = $noms.ContainsKey('BACKUP_ENCRYPTION_KEY') -and $noms['BACKUP_ENCRYPTION_KEY']

$modifs = (& git status --porcelain --untracked-files=no) -join "`n"
if ($modifs.Trim().Length -gt 0) {
  Stop-Erreur 'Des fichiers suivis par Git ont été modifiés à la main.' 'Sauvegardez-les ailleurs puis annulez-les (git stash), ou demandez de l''aide : le script ne jette jamais vos modifications.'
}
Write-Ok 'Aucune modification locale à protéger'

$avant = (& git rev-parse HEAD).Trim()
$brancheAvant = (& git rev-parse --abbrev-ref HEAD).Trim()
Write-Info "Version actuelle : $($avant.Substring(0, 7)) (branche $brancheAvant)"

# ---------------------------------------------------------------------------------------------------------------------
# -VerifierSeulement : LECTURE SEULE. Aucune sauvegarde créée, aucun dossier, aucune étiquette Git, aucun git fetch/checkout,
# aucune installation, aucune migration, aucun redémarrage. Tout ce qui écrit se trouve APRÈS ce bloc (un test le vérifie).
if ($VerifierSeulement) {
  Write-Etape 'Contrôle en lecture seule (-VerifierSeulement)'
  if ($cleSauvegarde) { Write-Ok 'Clé de sauvegarde chiffrée renseignée : la vraie mise à jour créera une sauvegarde vérifiée.' }
  elseif (Test-Commande 'docker') { Write-Ok 'Docker présent : la vraie mise à jour créera une copie PostgreSQL directe (non chiffrée).' }
  else { Write-Attention 'Ni clé de sauvegarde (BACKUP_ENCRYPTION_KEY) ni Docker : la vraie mise à jour s''arrêterait faute de sauvegarde possible.' }

  $distant = (& git ls-remote origin "refs/heads/$Branche" 2>$null)
  if ($LASTEXITCODE -eq 0 -and $distant) {
    $shaDistant = ($distant -split '\s+')[0]
    if ($shaDistant -eq $avant) { Write-Ok 'Vous avez déjà la dernière version validée.' }
    else { Write-Info "Une version plus récente existe : $($shaDistant.Substring(0, 7)) (vous avez $($avant.Substring(0, 7)))." }
  } else { Write-Attention 'Impossible de lire la version distante (connexion Internet ?) : rien n''a été modifié.' }

  & npm run --silent db:migrate:status *> $null
  if ($LASTEXITCODE -eq 0) { Write-Ok 'Base de données : aucune migration en attente.' }
  else { Write-Info 'Base de données : des migrations sont en attente (ou la base est injoignable) ; elles seraient appliquées après sauvegarde.' }

  Write-Host ''
  Write-Ok 'Contrôle terminé : RIEN n''a été modifié (ni fichier, ni base, ni version, ni processus).'
  exit 0
}

# ---------------------------------------------------------------------------------------------------------------------
Write-Etape '2/8  Sauvegarde préalable des données'
New-Item -ItemType Directory -Force -Path $DossierJournal | Out-Null
$horodatage = Get-Date -Format 'yyyyMMdd-HHmmss'
$sauvegardeOk = $false

if ($cleSauvegarde) {
  & npm run --silent backup
  if ($LASTEXITCODE -eq 0) { $sauvegardeOk = $true; Write-Ok 'Sauvegarde chiffrée et vérifiée créée (dossier backups)' }
  else { Write-Attention 'La sauvegarde chiffrée a échoué ; tentative avec une copie PostgreSQL directe.' }
}
if (-not $sauvegardeOk -and (Test-Commande 'docker')) {
  New-Item -ItemType Directory -Force -Path (Join-Path $Racine 'backups') | Out-Null
  $fichier = "avant-maj-$horodatage.dump"
  & docker compose -f $ComposeDev exec -T postgres sh -c 'pg_dump -U robrun -d robrun -Fc -f /tmp/avant-maj.dump'
  if ($LASTEXITCODE -eq 0) {
    & docker compose -f $ComposeDev cp 'postgres:/tmp/avant-maj.dump' (Join-Path (Join-Path $Racine 'backups') $fichier)
    if ($LASTEXITCODE -eq 0 -and (Test-Path (Join-Path (Join-Path $Racine 'backups') $fichier))) {
      $taille = (Get-Item (Join-Path (Join-Path $Racine 'backups') $fichier)).Length
      if ($taille -gt 1024) { $sauvegardeOk = $true; Write-Ok "Copie PostgreSQL créée : backups\$fichier (non chiffrée : gardez-la privée)" }
    }
  }
}
if (-not $sauvegardeOk) {
  Stop-Erreur 'Aucune sauvegarde n''a pu être créée : la mise à jour est annulée par sécurité.' 'Démarrez la base (Docker Desktop), ou renseignez BACKUP_ENCRYPTION_KEY (32 caractères ou plus) dans .env, puis relancez.'
}

# ---------------------------------------------------------------------------------------------------------------------
Write-Etape '3/8  Mémorisation de la version actuelle (pour le retour arrière)'
$etiquette = "avant-maj-$horodatage"
& git tag $etiquette $avant 2>$null
@($avant, $brancheAvant, $etiquette, $horodatage) | Set-Content -Path $FichierPrecedent -Encoding UTF8
Write-Ok "Version $($avant.Substring(0, 7)) mémorisée (étiquette Git $etiquette)"

# ---------------------------------------------------------------------------------------------------------------------
Write-Etape '4/8  Récupération de la version validée'
& git fetch origin $Branche
if ($LASTEXITCODE -ne 0) { Stop-Erreur 'git fetch a échoué.' 'Vérifiez la connexion Internet et l''accès au dépôt GitHub.' }
if ($Commit.Length -gt 0) { $cible = $Commit } else { $cible = "origin/$Branche" }
$cibleSha = (& git rev-parse --verify "$cible^{commit}" 2>$null)
if ($LASTEXITCODE -ne 0 -or -not $cibleSha) { Stop-Erreur "Version « $cible » introuvable." 'Vérifiez le nom de la branche ou du commit.' }
$cibleSha = $cibleSha.Trim()
if ($cibleSha -eq $avant) {
  Write-Ok 'Vous avez déjà la dernière version validée ; les étapes suivantes vérifient quand même la base et le démarrage.'
} else {
  & git checkout --detach $cibleSha 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) { Stop-Erreur 'Le changement de version a échoué.' 'Aucun fichier n''a été perdu ; relancez ou lancez .\scripts\revenir-version.ps1.' }
  Write-Ok "Version installée : $($cibleSha.Substring(0, 7))"
}

# ---------------------------------------------------------------------------------------------------------------------
Write-Etape '5/8  Dépendances'
& npm ci --no-audit --no-fund
if ($LASTEXITCODE -ne 0) {
  Write-Attention 'npm ci a échoué ; tentative avec npm install.'
  & npm install --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { Stop-Erreur 'L''installation des dépendances a échoué.' 'Lisez le message ci-dessus (réseau ? espace disque ?), puis relancez, ou revenez : .\scripts\revenir-version.ps1' }
}
Write-Ok 'Dépendances installées'

# ---------------------------------------------------------------------------------------------------------------------
Write-Etape '6/8  Migrations de la base (sécurisées, additives)'
if (Test-Commande 'docker') { & docker compose -f $ComposeDev up -d 2>&1 | Out-Null }
if ($cleSauvegarde) {
  & npm run --silent db:migrate:safe
} else {
  & npm run --silent db:migrate:deploy
}
if ($LASTEXITCODE -ne 0) {
  Stop-Erreur 'Les migrations n''ont pas pu être appliquées.' 'Votre sauvegarde est intacte. Revenez au code précédent avec .\scripts\revenir-version.ps1 (les tables ajoutées sont ignorées par l''ancien code).'
}
Write-Ok 'Base à jour (les données existantes n''ont pas été modifiées)'

# ---------------------------------------------------------------------------------------------------------------------
Write-Etape '7/8  Redémarrage du site et du bot'
if ($SansRedemarrage) {
  Write-Info 'Redémarrage ignoré (-SansRedemarrage) : redémarrez vous-même le site et le bot.'
} else {
  # Arrêt des SEULS processus Node lancés depuis ce dossier (site Next, bot tsx) ; rien d'autre n'est touché.
  try {
    $procs = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction Stop |
      Where-Object { $_.CommandLine -and $_.CommandLine.ToLower().Contains($Racine.ToLower()) -and $_.ProcessId -ne $PID }
    foreach ($p in $procs) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
    if ($procs) { Write-Info "$(@($procs).Count) ancien(s) processus site/bot arrêté(s)." ; Start-Sleep -Seconds 3 }
  } catch { Write-Attention 'Arrêt automatique impossible : fermez vous-même les fenêtres « ROB RUN - site » et « ROB RUN - bot ».' }

  function Start-Fenetre([string]$Titre, [string]$ScriptNpm) {
    $commande = "`$Host.UI.RawUI.WindowTitle = '$Titre'; npm run $ScriptNpm"
    Start-Process -FilePath 'powershell.exe' -WorkingDirectory $Racine -ArgumentList @('-NoExit', '-NoProfile', '-Command', $commande) | Out-Null
  }
  Start-Fenetre 'ROB RUN - site' 'dev:web'
  Start-Fenetre 'ROB RUN - bot' 'dev:bot'
  Write-Ok 'Site et bot relancés dans deux nouvelles fenêtres (fermez les anciennes fenêtres vides)'
}

# ---------------------------------------------------------------------------------------------------------------------
Write-Etape '8/8  Vérification automatique'
$repond = $false
for ($i = 0; $i -lt 60; $i++) {
  try {
    $r = Invoke-WebRequest -Uri "$UrlSite/api/health" -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
    if ($r.StatusCode -eq 200) { $repond = $true; break }
  } catch { }
  Start-Sleep -Seconds 2
}
if ($repond) { Write-Ok "Le site répond (santé : OK) sur $UrlSite" }
else { Write-Attention 'Le site ne répond pas encore (première compilation longue ?). Regardez la fenêtre « ROB RUN - site ». Si une erreur persiste : .\scripts\revenir-version.ps1' }

& npm run --silent db:migrate:status *> $null
if ($LASTEXITCODE -eq 0) { Write-Ok 'Migrations : aucune en attente' } else { Write-Attention 'Des migrations apparaissent encore en attente.' }

& npm run --silent doctor -- --sans-site
if ($LASTEXITCODE -eq 0) { Write-Ok 'Diagnostic : aucune erreur' } else { Write-Attention 'Le diagnostic signale des points à corriger (lignes [X] ci-dessus, avec l''action à faire).' }

Write-Host ''
Write-Host "Mise à jour terminée : $($avant.Substring(0, 7)) -> $((& git rev-parse --short HEAD).Trim())" -ForegroundColor Green
Write-Host 'Ouvrez /admin/sante sur le site, puis /admin/autopilot pour analyser votre serveur (rien n''est écrit sur Discord sans votre validation).' -ForegroundColor White
Write-Host 'Retour arrière si besoin :  .\scripts\revenir-version.ps1' -ForegroundColor White
