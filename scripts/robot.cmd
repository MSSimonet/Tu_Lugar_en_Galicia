@echo off
rem Pone en marcha el robot de tareas programadas y su alarma. Doble clic, o Windows+R y pegar la ruta.
chcp 65001 >nul
title Robot de tareas programadas
cd /d "%~dp0.."
if not exist .audit mkdir .audit
>>.audit\robot.log echo ---- ventana abierta
>>.audit\robot.log 2>&1 where node
node scripts\robot.mjs
>>.audit\robot.log echo codigo de salida %errorlevel%
echo.
pause
