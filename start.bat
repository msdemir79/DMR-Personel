@echo off
cd /d "%~dp0"
title DMR-Personel
echo DMR-Personel baslatiliyor...
echo Tarayicidan acin:  http://localhost:1510
echo Kapatmak icin bu pencereyi kapatin.
node server.js
pause
