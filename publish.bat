@echo off
title Luffy Chess - publish
cd /d "%~dp0"

rem Sends the changes in this folder to GitHub. The website and the Android file (APK)
rem are then rebuilt there by themselves.
where git >nul 2>nul
if errorlevel 1 goto nogit

set "VERSION="
for /f "delims=" %%v in ('node -p "require('./package.json').version" 2^>nul') do set "VERSION=%%v"

git add -A
git diff --cached --quiet
if errorlevel 1 git commit -m "Luffy Chess %VERSION%"
git push origin main
if errorlevel 1 goto failed

echo.
echo Done. The website and the APK are ready in about ten minutes:
echo   https://mox997.github.io/chess-dojo/
echo   https://github.com/MOX997/chess-dojo/releases/tag/latest
echo.
pause
exit /b 0

:nogit
echo.
echo Git is not installed on this computer: https://git-scm.com/download/win
echo.
pause
exit /b 1

:failed
echo.
echo GitHub did not accept the changes. Read the lines above.
echo If a sign-in window opened, finish it and run this file again.
echo.
pause
exit /b 1
