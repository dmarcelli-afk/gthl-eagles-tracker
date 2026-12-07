@echo off
title Toronto Eagles U10 A West - Public Mobile Access
cd /d "%~dp0"

set "CLOUDFLARED=cloudflared"
where cloudflared >nul 2>nul
if %errorlevel% neq 0 (
    if exist "C:\Program Files (x86)\cloudflared\cloudflared.exe" (
        set "CLOUDFLARED=C:\Program Files (x86)\cloudflared\cloudflared.exe"
    ) else if exist "C:\Program Files\cloudflared\cloudflared.exe" (
        set "CLOUDFLARED=C:\Program Files\cloudflared\cloudflared.exe"
    ) else (
        echo Cloudflare Tunnel ^(cloudflared^) is not installed yet.
        echo.
        echo To install it once ^(free, no account needed for quick links^), run:
        echo   winget install --id Cloudflare.cloudflared
        echo.
        echo Then close and re-run start-public.bat!
        echo.
        pause
        exit /b 1
    )
)

echo Starting local dashboard server on port 3000...
start "Eagles Dashboard Server" /min cmd /c "cd /d "%~dp0" && node server.mjs"
timeout /t 2 /nobreak >nul

echo.
echo Opening public HTTPS link for mobile devices ^(works off Wi-Fi^)...
echo Look for the https://....trycloudflare.com URL below and share it with team management!
echo Keep both windows open to stay online and auto-refresh daily at 11:59 PM.
echo.
"%CLOUDFLARED%" tunnel --url http://localhost:3000
pause
