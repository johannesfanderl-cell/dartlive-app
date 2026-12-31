@echo off
rem Dart Live am PC testen (ohne Raspberry). Benoetigt Node.js: https://nodejs.org
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js ist nicht installiert. Bitte von https://nodejs.org die LTS-Version installieren und diese Datei erneut starten. & pause & exit /b)
echo Dart Live startet ... Browser oeffnet http://localhost:3000
echo Zum Beenden dieses Fenster schliessen.
start "" http://localhost:3000
node server.js
pause
