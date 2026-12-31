@echo off
rem Abre el programa que cambia la contrasena de /admin. Doble clic, o Windows+R y pegar la ruta.
chcp 65001 >nul
title Contrasena del panel /admin
cd /d "%~dp0.."
if not exist .audit mkdir .audit
>>.audit\nueva-clave-admin.log echo ---- ventana abierta
>>.audit\nueva-clave-admin.log 2>&1 where node
node scripts\nueva-clave-admin.mjs
>>.audit\nueva-clave-admin.log echo codigo de salida %errorlevel%
echo.
pause
