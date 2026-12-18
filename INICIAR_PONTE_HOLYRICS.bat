@echo off
title MIB Church - Ponte Local Holyrics
cd /d "%~dp0"
echo Iniciando Ponte Local MIB Church <-> Holyrics na porta 3131...
echo Mantenha esta janela aberta no PC da projecao.
node holyrics-bridge.mjs
pause
