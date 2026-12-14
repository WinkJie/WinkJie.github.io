@echo off
chcp 65001 >nul
title 圣诞树相册 - 本地服务器 + 公网隧道
cd /d "%~dp0"

echo ============================================================
echo   圣诞树相册服务器启动器
echo ============================================================
echo.

REM ---- 1. 启动本地服务器（如果 3000 端口没被占用）----
echo [1/2] 启动本地服务器 (端口 3000) ...
netstat -ano | findstr ":3000 " | findstr LISTENING >nul
if %errorlevel%==0 (
    echo       服务器已在运行，跳过。
) else (
    start "圣诞树-本地服务器" /min cmd /c "node server.js > server.log 2>&1"
    timeout /t 2 >nul
    echo       本地服务器已启动。
)

REM ---- 2. 启动 pinggy 公网隧道 ----
echo [2/2] 正在申请免费公网域名（约需 20-40 秒）...
echo       申请成功后会显示两个 https 地址，任选其一发给别人即可。
echo.
echo ------------------------------------------------------------
ssh -tt -p 443 -R0:localhost:3000 -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o ServerAliveInterval=30 a.pinggy.io
echo ------------------------------------------------------------
echo.
echo 隧道已断开。按任意键关闭窗口。
pause >nul
