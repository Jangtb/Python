@echo off
title Explora Pucon (maqueta)
cd /d "%~dp0"
where npm >nul 2>nul || (echo Necesitas Node.js: https://nodejs.org & pause & exit /b)
if not exist node_modules call npm install
call npm run dev -- --open
pause
