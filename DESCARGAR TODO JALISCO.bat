@echo off
rem Descarga al archivo local (carpeta LECHUZA_DATOS, en D:) las listas de Jalisco:
rem   1) Penal oral: ultimo ano (solo trae numeros de expediente; es rapido)
rem   2) Guadalajara y resto del estado: 10 anos (desde el 18/11/2016, igual que SLP)
rem Va de lo mas reciente a lo mas antiguo. Se puede cerrar y volver a abrir: retoma donde iba.
title Lechuza Legal - descargando Jalisco
cd /d "%~dp0"
node --disable-warning=ExperimentalWarning indexar-jalisco.js --grupos=penal
node --disable-warning=ExperimentalWarning indexar-jalisco.js --grupos=zmg,foraneos --desde=2016-11-18
echo.
echo Listo. Puedes cerrar esta ventana.
pause
