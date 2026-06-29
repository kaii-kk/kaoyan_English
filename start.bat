@echo off
chcp 65001 >nul 2>nul
cd /d "%~dp0"
set PORT=8741

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not installed: https://nodejs.org
  pause
  exit /b 1
)

echo.
echo   == English Study Site ==
echo   ------------------------

:: -- Port cleanup --
echo   [Port] checking 8741 ...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":8741 " ^| findstr "LISTENING"') do (
  echo          port in use by PID %%a, killing...
  taskkill /F /PID %%a >nul 2>&1
  timeout /t 2 /nobreak >nul
  echo          freed
)

:: -- Start --
echo   [Start] launching...
echo.
node launcher.mjs
pause
