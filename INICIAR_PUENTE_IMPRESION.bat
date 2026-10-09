@echo off
title FoodCore - Puente de Impresion Local
cd /d "%~dp0"
echo ========================================================================
echo           FOODCORE RESTOBAR - PUENTE DE IMPRESION LOCAL
echo ========================================================================
echo Iniciando servidor de impresion...
node "%~dp0\scripts\print-bridge.js"
pause
