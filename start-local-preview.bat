@echo off
title Archive-At-Home Local Preview
cd /d "%~dp0"

echo ==================================================
echo   Archive-At-Home Web - Local Preview Server
echo ==================================================
echo.

if not exist "node_modules" (
  echo [1/2] Installing dependencies via npm install...
  call npm install
  if errorlevel 1 (
    echo Failed to install dependencies. Please ensure Node.js is installed.
    pause
    exit /b 1
  )
)

echo Starting VitePress dev server at http://127.0.0.1:5173/
echo Press Ctrl+C to stop the server.
echo.

if "%~1"=="--no-open" (
  call npx vitepress dev --host 127.0.0.1 --port 5173
) else (
  call npx vitepress dev --host 127.0.0.1 --port 5173 --open
)

pause
