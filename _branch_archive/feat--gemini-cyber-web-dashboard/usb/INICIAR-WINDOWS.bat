@echo off
setlocal
title Gemini-Code USB Launcher
set "ROOT=%~dp0.."
pushd "%ROOT%" >nul 2>&1
if errorlevel 1 (
  echo [ERRO] Nao foi possivel acessar a pasta do Gemini-Code.
  pause
  exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo [ERRO] Node.js nao encontrado neste computador.
  echo Instale Node.js LTS pelo site oficial: https://nodejs.org/
  pause
  popd
  exit /b 1
)
echo.
echo ==========================================
echo          GEMINI-CODE - USB
echo ==========================================
echo Este inicializador abre o painel local.
echo Ele nao executa comandos ocultos nem altera
echo configuracoes do Windows.
echo.
echo Endereco: http://127.0.0.1:4177
echo Feche esta janela para encerrar o servidor.
echo.
start "" http://127.0.0.1:4177
node cyber-web\server.js
set "RESULT=%ERRORLEVEL%"
echo.
if not "%RESULT%"=="0" echo O servidor terminou com codigo %RESULT%.
pause
popd
exit /b %RESULT%
