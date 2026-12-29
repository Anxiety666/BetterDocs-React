@echo off
rem Revient a la version d avant la derniere mise a jour (code seulement, base inchangee).
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\revenir-version.ps1" %*
pause
