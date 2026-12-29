@echo off
rem Met a jour votre installation (sauvegarde, migrations, redemarrage, verification). Voir docs\GUIDE-MISE-A-JOUR-WINDOWS.md.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\mettre-a-jour.ps1" %*
pause
