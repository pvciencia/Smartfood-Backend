@echo off
title FoodCore - Servidor de Impresion Termica
color 0A
echo ======================================================
echo    Iniciando FoodCore Local Print Bridge...
echo ======================================================
cd /d "%~dp0"
node scripts/print-bridge.js
pause
