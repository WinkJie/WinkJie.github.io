@echo off
title DeliZzz Web Collection - Server + Tunnel
cd /d "%~dp0"

echo ============================================================
echo   DeliZzz Web Collection
echo ============================================================
echo.

set PORT=3200
echo [1/2] Starting local server on port %PORT% ...
start "WebServer" /min cmd /c "node server.js > portal-server.log 2>&1"
timeout /t 3 >nul
echo       Local: http://localhost:%PORT%/

echo.
echo [2/2] Requesting free public https address (20-40 sec)...
echo       Two addresses will appear. Share either one.
echo       Free tunnel lasts about 60 minutes.
echo       Keep this window OPEN to keep the tunnel alive.
echo.
echo ------------------------------------------------------------
ssh -tt -p 443 -R0:localhost:%PORT% -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o ServerAliveInterval=30 a.pinggy.io
echo ------------------------------------------------------------
echo.
echo Tunnel closed. Press any key to exit.
pause >nul
