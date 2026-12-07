@echo off
title Toronto Eagles U10 A West Dashboard
cd /d "%~dp0"
echo Starting Toronto Eagles U10 A West Dashboard...
echo Open http://localhost:3000 in your browser.
echo Auto-refresh runs daily at 11:59 PM while this window is open.
echo.
node server.mjs
pause
