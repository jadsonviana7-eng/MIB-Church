@echo off
chcp 65001 >nul
title MIB Church - Ativar Ponte Automatica do Holyrics
setlocal

set "PASTA=%~dp0"
if "%PASTA:~-1%"=="\" set "PASTA=%PASTA:~0,-1%"

echo ========================================================
echo   MIB Church - Ativar Ponte Automatica do Holyrics
echo ========================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  if not exist "C:\Program Files\nodejs\node.exe" (
    echo [ERRO] Node.js nao encontrado neste computador.
    echo Instale o Node.js LTS em https://nodejs.org e execute novamente.
    pause
    exit /b 1
  )
)

if not exist "%PASTA%\holyrics-bridge.mjs" (
  echo [ERRO] Arquivo holyrics-bridge.mjs nao encontrado em:
  echo %PASTA%
  pause
  exit /b 1
)

if not exist "%PASTA%\INICIAR_PONTE_HOLYRICS_SILENCIOSO.vbs" (
  echo [ERRO] Arquivo INICIAR_PONTE_HOLYRICS_SILENCIOSO.vbs nao encontrado.
  pause
  exit /b 1
)

set "ATALHO=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\MIB Church - Ponte Holyrics.lnk"
set "VBS=%PASTA%\INICIAR_PONTE_HOLYRICS_SILENCIOSO.vbs"

powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $sc = $ws.CreateShortcut('%ATALHO%'); $sc.TargetPath = 'wscript.exe'; $sc.Arguments = '//B //Nologo \"' + '%VBS%' + '\"'; $sc.WorkingDirectory = '%PASTA%'; $sc.Description = 'Inicia a Ponte Local MIB Church <-> Holyrics em segundo plano'; $sc.Save()"
if errorlevel 1 (
  echo [ERRO] Nao foi possivel criar o atalho na Inicializacao do Windows.
  pause
  exit /b 1
)

echo [OK] Inicializacao automatica ativada no Windows!
echo      (A ponte abrira sozinha e em silencio sempre que ligar o PC)
echo.
echo Iniciando a ponte em segundo plano agora...
start "" wscript.exe //B //Nologo "%VBS%"

powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Sleep -Seconds 1; try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:3131/ping' -TimeoutSec 3; if ($r.ok) { Write-Host '[OK] Ponte Local ONLINE na porta 3131!' -ForegroundColor Green } } catch { Write-Host '[AVISO] Ponte iniciada, aguarde alguns segundos e teste no painel.' -ForegroundColor Yellow }"

echo.
echo Para desativar no futuro, execute: DESATIVAR_PONTE_NO_WINDOWS.bat
echo.
pause
