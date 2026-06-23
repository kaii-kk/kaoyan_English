@echo off
cd /d "%~dp0"
set PORT=8741

echo ============================================
echo   English Study Site - One-Click Start
echo   Port: %PORT%
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 goto :nonode

if not exist "server\node_modules" (
  echo [1/3] Installing server dependencies...
  pushd server
  call npm install --no-audit --no-fund
  popd
)
if exist "server\node_modules" echo [1/3] Server dependencies ready

if not exist "data\papers.json" (
  echo [2/3] No paper data found. Running scraper, about 1 min...
  if not exist "scraper\node_modules" (
    pushd scraper
    call npm install --no-audit --no-fund
    popd
  )
  pushd scraper
  call node scrape.mjs
  popd
)
if exist "data\papers.json" echo [2/3] Paper data ready

echo [3/3] Starting server in background (hidden window)...
echo.
echo   URL:    http://localhost:%PORT%
echo   Config: http://localhost:%PORT%/config.html
echo   Logs:   server\server.log
echo   Stop:   taskkill /F /IM node.exe   (or Task Manager)
echo.

:: 用 wscript 调用 hide-run.vbs 启动 node 进程（窗口样式 0 = 隐藏）
:: 该方式不会弹出任何额外终端窗口
wscript "%~dp0hide-run.vbs" "%~dp0server"

ping -n 3 127.0.0.1 >nul
start "" http://localhost:%PORT%

echo Done. Server is running in the background. This window can be closed.
ping -n 4 127.0.0.1 >nul
exit /b

:nonode
echo [ERROR] Node.js not found. Install Node 18+ from https://nodejs.org
echo.
pause
exit /b 1
