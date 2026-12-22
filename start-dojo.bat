@echo off
title Luffy Chess
cd /d "%~dp0"

rem Opens the app in the browser from this computer. No internet is needed.
where node >nul 2>nul
if errorlevel 1 goto builtin
node tools\serve.mjs
if errorlevel 1 goto failed
exit /b 0

:builtin
powershell -NoProfile -ExecutionPolicy Bypass -File "tools\serve.ps1"
if errorlevel 1 goto failed
exit /b 0

:failed
echo.
echo The app could not start. Make sure the "dist" folder exists and port 4180 is free.
pause
