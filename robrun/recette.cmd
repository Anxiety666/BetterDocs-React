@echo off
rem RECETTE EL ZOBIUM : menu Windows (double-clic). Ne supprime aucune donnee en dehors de la base JETABLE de recette. Voir docs\GUIDE-RECETTE.md
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [ERREUR] Node.js est introuvable. Installez Node.js 22 LTS : https://nodejs.org/fr/download
  echo           puis relancez ce fichier.
  pause
  exit /b 1
)
:menu
echo.
echo  ===== RECETTE EL ZOBIUM =====
echo   1  Demarrer la DEMONSTRATION (site + donnees fictives, aucun Discord requis)
echo   2  Ouvrir le guide de test interactif
echo   3  Ouvrir la bibliotheque graphique (425 ressources)
echo   4  Demarrer sur un serveur Discord de TEST (site + bot, fichier .env.recette)
echo   5  Verifier les prerequis (ne demarre rien)
echo   6  Tout arreter
echo   7  DIAGNOSTIC Discord du serveur de TEST (lecture seule, rien n'est envoye)
echo   8  Message de test unique dans un salon de TEST, puis nettoyage
echo   0  Quitter
echo.
choice /c 123456780 /n /m "Votre choix : "
if errorlevel 9 exit /b 0
if errorlevel 8 ( call :testmsg & goto menu )
if errorlevel 7 ( node scripts\recette.mjs discord diagnostic & goto menu )
if errorlevel 6 ( node scripts\recette.mjs stop & goto menu )
if errorlevel 5 ( node scripts\recette.mjs verifier & goto menu )
if errorlevel 4 ( node scripts\recette.mjs test & goto menu )
if errorlevel 3 ( node scripts\recette.mjs bibliotheque & goto menu )
if errorlevel 2 ( node scripts\recette.mjs guide & goto menu )
if errorlevel 1 ( node scripts\recette.mjs demo & goto menu )
goto menu

:testmsg
set /p CHAN="Identifiant du salon de TEST (jamais le serveur principal) : "
node scripts\recette.mjs discord envoyer-test %CHAN% --envoyer
set /p CLEAN="Supprimer maintenant ce message de test ? (o/n) : "
if /i "%CLEAN%"=="o" node scripts\recette.mjs discord nettoyer
exit /b 0
