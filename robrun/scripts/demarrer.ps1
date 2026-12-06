<#
.SYNOPSIS
  Démarre ROB RUN en développement sous Windows : vérifie les prérequis, la configuration, la base, les migrations,
  puis lance le site et le bot dans deux fenêtres PowerShell.

.DESCRIPTION
  Ce script est PRUDENT par construction :
    - il ne crée, n'écrase, ne modifie et n'affiche JAMAIS le fichier .env (il n'en lit que les NOMS de variables
      et si elles sont renseignées ; jamais une valeur n'est écrite à l'écran) ;
    - il ne supprime aucune donnée : pas de « docker compose down -v », pas de « prisma migrate reset »,
      seulement « docker compose up -d » et « prisma migrate deploy » (qui n'applique que les migrations en attente) ;
    - il s'arrête à la première erreur avec un message clair et l'action à faire.

  À lancer depuis le dossier robrun :   .\scripts\demarrer.ps1     (ou double-clic sur demarrer.cmd)

.PARAMETER VerifierSeulement
  Effectue uniquement les contrôles (prérequis, .env, Docker) ; ne démarre rien et ne touche pas à la base.

.PARAMETER SansBase
  Ne démarre pas PostgreSQL avec Docker (vous utilisez une base déjà disponible via DATABASE_URL).

.PARAMETER SansBot
  Ne lance que le site.
#>
[CmdletBinding()]
param(
  [switch]$VerifierSeulement,
  [switch]$SansBase,
  [switch]$SansBot
)

# Les commandes natives (docker, npm, node) écrivent parfois sur stderr sans être en erreur : on contrôle
# explicitement $LASTEXITCODE plutôt que de laisser PowerShell interrompre le script.
$ErrorActionPreference = 'Continue'
Set-StrictMode -Version 2.0

$Racine = Split-Path -Parent $PSScriptRoot
$FichierEnv = Join-Path $Racine '.env'
$ComposeDev = 'docker-compose.dev.yml'
$UrlSite = 'http://localhost:3000'

function Write-Etape([string]$Texte) { Write-Host ''; Write-Host "== $Texte" -ForegroundColor Cyan }
function Write-Ok([string]$Texte) { Write-Host "  [OK]      $Texte" -ForegroundColor Green }
function Write-Attention([string]$Texte) { Write-Host "  [ATTENTION] $Texte" -ForegroundColor Yellow }
function Write-Info([string]$Texte) { Write-Host "  $Texte" }

# Arrête le script avec un message clair : ce qui ne va pas, puis quoi faire.
function Stop-Erreur([string]$Probleme, [string]$Action) {
  Write-Host ''
  Write-Host "  [ERREUR]  $Probleme" -ForegroundColor Red
  if ($Action) { Write-Host "            -> $Action" -ForegroundColor Red }
  Write-Host ''
  Write-Host '  Rien n''a été supprimé ni écrasé. Corrigez le point ci-dessus puis relancez le script.' -ForegroundColor Red
  exit 1
}

function Test-Commande([string]$Nom) { return [bool](Get-Command $Nom -ErrorAction SilentlyContinue) }

Set-Location $Racine
Write-Host ''
Write-Host 'ROB RUN - démarrage du développement (Windows)' -ForegroundColor White
Write-Host "Dossier : $Racine"

# ---------------------------------------------------------------------------------------------------------------------
Write-Etape '1/7  Prérequis logiciels'

if (-not (Test-Path (Join-Path $Racine 'package.json')) -or -not (Test-Path (Join-Path $Racine 'docker-compose.dev.yml'))) {
  Stop-Erreur 'Ce script doit se trouver dans le dossier robrun du projet (package.json introuvable).' 'Ouvrez PowerShell dans le dossier robrun puis lancez .\scripts\demarrer.ps1'
}

if (-not (Test-Commande 'node')) {
  Stop-Erreur 'Node.js est introuvable.' 'Installez Node.js 22 (LTS) depuis https://nodejs.org/fr/download puis rouvrez PowerShell.'
}
$versionNode = (& node --version).Trim()
if ($versionNode -match '^v(\d+)\.') {
  $majeurNode = [int]$Matches[1]
} else {
  Stop-Erreur "Version de Node.js illisible : $versionNode" 'Réinstallez Node.js 22 (LTS).'
}
if ($majeurNode -lt 22) {
  Stop-Erreur "Node.js $versionNode est trop ancien (22 ou plus requis)." 'Installez Node.js 22 (LTS) depuis https://nodejs.org/fr/download.'
}
Write-Ok "Node.js $versionNode"

if (-not (Test-Commande 'npm')) { Stop-Erreur 'npm est introuvable.' 'Réinstallez Node.js 22 (npm est fourni avec).' }
$versionNpm = (& npm --version).Trim()
Write-Ok "npm $versionNpm"

if (-not $SansBase) {
  if (-not (Test-Commande 'docker')) {
    Stop-Erreur 'Docker est introuvable (nécessaire pour la base PostgreSQL de développement).' 'Installez Docker Desktop (https://www.docker.com/products/docker-desktop/), ou utilisez -SansBase si vous avez déjà une base.'
  }
  & docker info *> $null
  if ($LASTEXITCODE -ne 0) {
    Stop-Erreur 'Docker est installé mais ne répond pas.' 'Lancez Docker Desktop, attendez que la baleine soit verte, puis relancez ce script.'
  }
  Write-Ok 'Docker répond'
} else {
  Write-Info 'Docker ignoré (-SansBase) : la base doit déjà être joignable via DATABASE_URL.'
}

# ---------------------------------------------------------------------------------------------------------------------
Write-Etape '2/7  Fichier .env (jamais modifié, jamais affiché)'

if (-not (Test-Path -LiteralPath $FichierEnv -PathType Leaf)) {
  Stop-Erreur 'Le fichier .env est introuvable dans le dossier robrun.' 'Créez-le vous-même : Copy-Item .env.example .env, puis renseignez-le (voir docs\GUIDE-WINDOWS.md, étape 5). Ce script ne le crée pas.'
}

# Lecture SEULE : on ne retient que « nom -> renseigné ou non ». Aucune valeur n'est conservée ni affichée.
$renseignees = @{}
foreach ($ligne in (Get-Content -LiteralPath $FichierEnv -Encoding UTF8)) {
  if ($ligne -match '^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$') {
    $nom = $Matches[1]
    $valeur = $Matches[2].Trim('"', "'")
    $renseignees[$nom] = ($valeur.Length -gt 0) -and ($valeur -notmatch '^(change-me|changeme|\.\.\.|xxx|your[-_])')
  }
}
$requises = @('DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'DISCORD_BOT_TOKEN', 'DISCORD_GUILD_ID', 'DISCORD_REDIRECT_URI', 'SESSION_SECRET', 'DATABASE_URL')
if (-not $SansBase) { $requises += 'POSTGRES_PASSWORD' }
$manquantes = @($requises | Where-Object { -not ($renseignees.ContainsKey($_) -and $renseignees[$_]) })
# Administrateurs principaux : ADMIN_DISCORD_USER_IDS (liste séparée par des virgules) OU, à défaut, l'ancienne ADMIN_DISCORD_USER_ID.
$adminListe = $renseignees.ContainsKey('ADMIN_DISCORD_USER_IDS') -and $renseignees['ADMIN_DISCORD_USER_IDS']
$adminAncien = $renseignees.ContainsKey('ADMIN_DISCORD_USER_ID') -and $renseignees['ADMIN_DISCORD_USER_ID']
if (-not ($adminListe -or $adminAncien)) { $manquantes += 'ADMIN_DISCORD_USER_IDS (ou l''ancienne ADMIN_DISCORD_USER_ID)' }
$requises += 'ADMIN_DISCORD_USER_IDS'
if ($manquantes.Count -gt 0) {
  Stop-Erreur ("Variables absentes ou non renseignées dans .env : " + ($manquantes -join ', ')) 'Ouvrez .env avec le Bloc-notes et complétez-les (voir docs\GUIDE-WINDOWS.md, étape 5). Leurs valeurs ne sont jamais affichées par ce script.'
}
Write-Ok ("Fichier .env présent, {0} variables requises renseignées" -f $requises.Count)

if ($VerifierSeulement) {
  Write-Etape 'Contrôles terminés (-VerifierSeulement) : rien n''a été démarré.'
  exit 0
}

# ---------------------------------------------------------------------------------------------------------------------
Write-Etape '3/7  Dépendances npm'

if (-not (Test-Path (Join-Path $Racine 'node_modules'))) {
  Write-Info 'node_modules absent : npm install (quelques minutes la première fois)...'
  & npm install
  if ($LASTEXITCODE -ne 0) { Stop-Erreur 'npm install a échoué.' 'Lisez le message ci-dessus (réseau ? espace disque ?) puis relancez ce script.' }
}
Write-Ok 'Dépendances installées'

# ---------------------------------------------------------------------------------------------------------------------
Write-Etape '4/7  Base de données PostgreSQL'

if (-not $SansBase) {
  & docker compose -f $ComposeDev up -d
  if ($LASTEXITCODE -ne 0) {
    Stop-Erreur 'docker compose up a échoué.' 'Vérifiez que Docker Desktop tourne et que le port 5432 n''est pas déjà utilisé par un autre PostgreSQL (arrêtez-le).'
  }
  Write-Info 'Attente de la disponibilité de PostgreSQL (60 s au plus)...'
  $pret = $false
  for ($i = 0; $i -lt 30; $i++) {
    & docker compose -f $ComposeDev exec -T postgres pg_isready -U robrun -d robrun *> $null
    if ($LASTEXITCODE -eq 0) { $pret = $true; break }
    Start-Sleep -Seconds 2
  }
  if (-not $pret) {
    Stop-Erreur 'PostgreSQL ne répond pas après 60 secondes.' 'Affichez les journaux avec : docker compose -f docker-compose.dev.yml logs postgres'
  }
  Write-Ok 'PostgreSQL prêt (les données existantes sont conservées : volume Docker pgdata-dev)'
} else {
  Write-Info 'Démarrage de la base ignoré (-SansBase).'
}

# ---------------------------------------------------------------------------------------------------------------------
Write-Etape '5/7  Migrations'

Write-Info 'État des migrations (lecture seule) :'
& npm run --silent db:migrate:status
$statut = $LASTEXITCODE
if ($statut -ne 0) {
  Write-Info 'Des migrations sont en attente (ou l''état est illisible) : application des seules migrations manquantes...'
} else {
  Write-Info 'Aucune migration en attente ; vérification finale...'
}
# « migrate deploy » n'applique que ce qui manque, n'efface rien et ne réinitialise jamais la base.
& npm run --silent db:migrate:deploy
if ($LASTEXITCODE -ne 0) {
  Stop-Erreur 'Les migrations n''ont pas pu être appliquées.' 'Vérifiez DATABASE_URL (même mot de passe que POSTGRES_PASSWORD) et que PostgreSQL tourne ; lisez le message ci-dessus. Aucune donnée n''a été supprimée.'
}
Write-Ok 'Base à jour'

# ---------------------------------------------------------------------------------------------------------------------
Write-Etape '6/7  Diagnostic (informatif, ne bloque pas)'

& npm run --silent doctor -- --sans-site
if ($LASTEXITCODE -ne 0) {
  Write-Attention 'Le diagnostic signale au moins un point à corriger (lignes [X] ci-dessus, avec l''action à faire).'
  Write-Attention 'Le site peut démarrer, mais la connexion Discord ou le bot peuvent échouer tant que ce n''est pas corrigé.'
} else {
  Write-Ok 'Diagnostic sans erreur'
}

# ---------------------------------------------------------------------------------------------------------------------
Write-Etape '7/7  Lancement du site et du bot'

function Start-Fenetre([string]$Titre, [string]$ScriptNpm) {
  $commande = "`$Host.UI.RawUI.WindowTitle = '$Titre'; npm run $ScriptNpm"
  Start-Process -FilePath 'powershell.exe' -WorkingDirectory $Racine -ArgumentList @('-NoExit', '-NoProfile', '-Command', $commande) | Out-Null
}

function Test-PortOccupe([int]$Port) {
  try { return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop) } catch { return $false }
}

# Détection au mieux d'un bot déjà lancé (évite d'en démarrer un second). En cas de doute, on n'empêche rien.
function Test-BotDejaLance {
  try {
    $procs = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction Stop
    return [bool]($procs | Where-Object { $_.CommandLine -and $_.CommandLine -like '*tsx*' -and $_.CommandLine -like '*src*index.ts*' })
  } catch { return $false }
}

if (Test-PortOccupe 3000) {
  Write-Attention 'Le port 3000 est déjà utilisé (site déjà lancé ?) : le site n''est pas relancé.'
} else {
  Start-Fenetre 'ROB RUN - site' 'dev:web'
  Write-Ok 'Site lancé dans une nouvelle fenêtre'
}

if ($SansBot) {
  Write-Info 'Bot ignoré (-SansBot).'
} elseif (Test-BotDejaLance) {
  Write-Attention 'Un bot semble déjà lancé : un second n''est pas démarré.'
} else {
  Start-Fenetre 'ROB RUN - bot' 'dev:bot'
  Write-Ok 'Bot lancé dans une nouvelle fenêtre'
}

Write-Info 'Attente de la réponse du site (90 s au plus)...'
$repond = $false
for ($i = 0; $i -lt 45; $i++) {
  try {
    $r = Invoke-WebRequest -Uri "$UrlSite/api/health" -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
    if ($r.StatusCode -eq 200) { $repond = $true; break }
  } catch { }
  Start-Sleep -Seconds 2
}
if ($repond) {
  Write-Ok "Le site répond sur $UrlSite"
} else {
  Write-Attention 'Le site ne répond pas encore : regardez la fenêtre « ROB RUN - site » (la première compilation est longue ; une erreur y serait affichée).'
}

Write-Host ''
Write-Host "Ouvrez $UrlSite (exactement « localhost »). Pour tout arrêter : fermez les deux fenêtres « ROB RUN », puis," -ForegroundColor White
Write-Host '  si vous voulez aussi arrêter la base :  docker compose -f docker-compose.dev.yml stop   (sans « down -v » : vos données restent).' -ForegroundColor White
