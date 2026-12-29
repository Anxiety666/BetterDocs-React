<#
.SYNOPSIS
  Revient à la version installée AVANT la dernière mise à jour (code seulement ; vos données ne sont pas touchées).

.DESCRIPTION
  Les migrations de ces versions sont additives : l'ancien code ignore simplement les nouvelles tables, il n'y a donc PAS de
  restauration de base à faire pour revenir en arrière. Ce script ne restaure jamais la base et ne supprime rien.
  Une restauration de base n'est un dernier recours (docs\SAUVEGARDES-ET-RESTAURATION.md : toujours vers une base VIDE distincte).

.PARAMETER Version
  Commit ou étiquette précis (défaut : celui mémorisé par mettre-a-jour.ps1).
#>
[CmdletBinding()]
param([string]$Version = '', [switch]$Forcer)

$ErrorActionPreference = 'Continue'
Set-StrictMode -Version 2.0
$Racine = Split-Path -Parent $PSScriptRoot
$FichierPrecedent = Join-Path (Join-Path $Racine 'mise-a-jour-logs') 'version-precedente.txt'
$UrlSite = 'http://localhost:3000'

function Write-Etape([string]$Texte) { Write-Host ''; Write-Host "== $Texte" -ForegroundColor Cyan }
function Write-Ok([string]$Texte) { Write-Host "  [OK]      $Texte" -ForegroundColor Green }
function Write-Attention([string]$Texte) { Write-Host "  [ATTENTION] $Texte" -ForegroundColor Yellow }
function Stop-Erreur([string]$Probleme, [string]$Action) {
  Write-Host "  [ERREUR]  $Probleme" -ForegroundColor Red
  if ($Action) { Write-Host "            -> $Action" -ForegroundColor Red }
  Write-Host '            -> Pour demander de l''aide : npm run diagnostic (rapport anonymisé).' -ForegroundColor Red
  exit 1
}

Set-Location $Racine
if ($Version.Length -eq 0) {
  if (-not (Test-Path $FichierPrecedent)) { Stop-Erreur 'Aucune version précédente mémorisée.' 'Indiquez-la : .\scripts\revenir-version.ps1 -Version <commit ou étiquette avant-maj-...>' }
  $Version = (Get-Content $FichierPrecedent)[0].Trim()
}

Write-Etape '1/4  Contrôle'
$modifs = (& git status --porcelain --untracked-files=no) -join "`n"
if ($modifs.Trim().Length -gt 0) { Stop-Erreur 'Des fichiers suivis ont été modifiés à la main.' 'Sauvegardez-les ailleurs puis annulez-les (git stash).' }
$sha = (& git rev-parse --verify "$Version^{commit}" 2>$null)
if ($LASTEXITCODE -ne 0 -or -not $sha) { Stop-Erreur "Version « $Version » introuvable." 'Vérifiez le commit ou l''étiquette (git tag).' }
$sha = $sha.Trim()
Write-Ok "Retour vers $($sha.Substring(0, 7))"

Write-Etape '1b  Compatibilité avec la base de données actuelle'
$verdict = & npm run --silent maj:verifier-retour -- $sha 2>&1
$codeVerdict = $LASTEXITCODE
$verdict | ForEach-Object { Write-Host "  $_" }
if ($codeVerdict -eq 3) {
  if (-not $Forcer) {
    Stop-Erreur 'Remettre seulement l''ancien code ne suffit pas : la base de données contient des changements que cette ancienne version ne supporte pas.' 'Gardez la version actuelle, ou restaurez une sauvegarde vers une base VIDE distincte (docs\SAUVEGARDES-ET-RESTAURATION.md). Pour passer outre à vos risques : -Forcer.'
  }
  Write-Host ''
  Write-Host '  ################################################################################' -ForegroundColor Red
  Write-Host '  #  ATTENTION - RETOUR FORCÉ : cette ancienne version est INCOMPATIBLE avec votre base.' -ForegroundColor Red
  Write-Host '  #  Elle peut planter, refuser des actions ou écrire des données incohérentes.' -ForegroundColor Red
  Write-Host '  #  Aucune donnée n''est supprimée par ce script, mais les écritures faites ensuite par' -ForegroundColor Red
  Write-Host '  #  l''ancien code peuvent être difficiles à réparer. Dernier recours uniquement.' -ForegroundColor Red
  Write-Host '  ################################################################################' -ForegroundColor Red
  $phrase = "FORCER LE RETOUR $($sha.Substring(0, 7))"
  if (-not [Environment]::UserInteractive) { Stop-Erreur 'Le retour forcé exige une confirmation tapée à la main (session non interactive).' 'Relancez dans un terminal ouvert par vous.' }
  $saisie = Read-Host "  Pour confirmer, tapez exactement : $phrase"
  if ($saisie -cne $phrase) { Stop-Erreur 'Confirmation différente : le retour forcé est annulé, rien n''a été modifié.' '' }
  # Filet de sécurité : une sauvegarde fraîche est obligatoire avant de forcer.
  & npm run --silent backup
  if ($LASTEXITCODE -ne 0) { Stop-Erreur 'Aucune sauvegarde fraîche n''a pu être créée : le retour forcé est annulé par sécurité.' 'Renseignez BACKUP_ENCRYPTION_KEY dans le fichier de configuration et démarrez la base, puis relancez.' }
  Write-Ok 'Sauvegarde de sécurité créée avant le retour forcé.'
} elseif ($codeVerdict -eq 2) {
  Write-Attention 'Compatible avec réserves : certaines fonctions récentes seront inactives avec l''ancienne version.'
} elseif ($codeVerdict -ne 0) {
  Stop-Erreur 'Le contrôle de compatibilité n''a pas pu se terminer.' 'Relancez, ou utilisez -Forcer si vous savez ce que vous faites.'
} else { Write-Ok 'Schéma de base compatible avec cette version.' }

Write-Etape '2/4  Code et dépendances'
& git checkout --detach $sha 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { Stop-Erreur 'Le changement de version a échoué.' '' }
& npm ci --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { & npm install --no-audit --no-fund }
if ($LASTEXITCODE -ne 0) { Stop-Erreur 'Les dépendances n''ont pas pu être installées.' 'Vérifiez le réseau puis relancez.' }
Write-Ok 'Ancien code et dépendances en place (base de données inchangée)'

Write-Etape '3/4  Redémarrage'
try {
  $procs = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction Stop |
    Where-Object { $_.CommandLine -and $_.CommandLine.ToLower().Contains($Racine.ToLower()) -and $_.ProcessId -ne $PID }
  foreach ($p in $procs) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 3
} catch { Write-Attention 'Fermez vous-même les anciennes fenêtres « ROB RUN ».' }
foreach ($x in @(@('ROB RUN - site', 'dev:web'), @('ROB RUN - bot', 'dev:bot'))) {
  $commande = "`$Host.UI.RawUI.WindowTitle = '$($x[0])'; npm run $($x[1])"
  Start-Process -FilePath 'powershell.exe' -WorkingDirectory $Racine -ArgumentList @('-NoExit', '-NoProfile', '-Command', $commande) | Out-Null
}
Write-Ok 'Site et bot relancés'

Write-Etape '4/4  Vérification'
$repond = $false
for ($i = 0; $i -lt 60; $i++) {
  try { $r = Invoke-WebRequest -Uri "$UrlSite/api/health" -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop; if ($r.StatusCode -eq 200) { $repond = $true; break } } catch { }
  Start-Sleep -Seconds 2
}
if ($repond) { Write-Ok 'Le site répond.' } else { Write-Attention 'Le site ne répond pas encore : regardez la fenêtre « ROB RUN - site ».' }
Write-Host ''
Write-Host 'Retour terminé. Pour réinstaller la version validée : .\scripts\mettre-a-jour.ps1' -ForegroundColor Green
