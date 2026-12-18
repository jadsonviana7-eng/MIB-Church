@echo off
chcp 65001 >nul
title MIB Church - Desativar Ponte Automatica do Holyrics
setlocal

echo ========================================================
echo   MIB Church - Desativar Ponte Automatica do Holyrics
echo ========================================================
echo.

set "ATALHO=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\MIB Church - Ponte Holyrics.lnk"

if exist "%ATALHO%" (
  del /f /q "%ATALHO%"
  echo [OK] Atalho removido da Inicializacao do Windows.
) else (
  echo [INFO] Inicializacao automatica ja estava desativada.
)

powershell -NoProfile -ExecutionPolicy Bypass -Command "$procs = Get-CimInstance Win32_Process -Filter \"Name = 'node.exe'\" | Where-Object { $_.CommandLine -like '*holyrics-bridge.mjs*' }; if ($procs) { $procs | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Write-Host '[OK] Ponte em segundo plano encerrada.' -ForegroundColor Green } else { Write-Host '[INFO] Nenhuma ponte rodando em segundo plano neste momento.' }"

echo.
pause
