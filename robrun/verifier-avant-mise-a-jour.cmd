@echo off
rem Controle SANS AUCUNE MODIFICATION (lecture seule) : dit si la mise a jour est possible. Voir docs\MISE-A-JOUR-EN-3-CLICS.md.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\mettre-a-jour.ps1" -VerifierSeulement %*
pause
