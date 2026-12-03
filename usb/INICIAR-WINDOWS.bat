@echo off
setlocal
title Gemini-Code USB Launcher
set "SCRIPT_DIR=%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [ERRO] Node.js 22 ou superior nao encontrado.
  echo Instale Node.js LTS pelo site oficial: https://nodejs.org/
  pause
  exit /b 1
)
node "%SCRIPT_DIR%launcher.js"
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" (
  echo.
  echo O inicializador terminou com codigo %RESULT%.
  pause
)
exit /b %RESULT%
