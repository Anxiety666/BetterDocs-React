@echo off
rem Lance scripts\demarrer.ps1 (verifications, base, migrations, site et bot). Voir docs\GUIDE-WINDOWS.md.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\demarrer.ps1" %*
if errorlevel 1 pause
