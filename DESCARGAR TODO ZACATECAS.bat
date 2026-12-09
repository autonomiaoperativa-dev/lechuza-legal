@echo off
rem Descarga al archivo local (carpeta LECHUZA_DATOS, en D:) las listas de los 64 juzgados de Zacatecas,
rem 10 anos (desde el 18/11/2016, igual que SLP y Jalisco).
rem Va de lo mas reciente a lo mas antiguo. Se puede cerrar y volver a abrir: retoma donde iba.
title Lechuza Legal - descargando Zacatecas
cd /d "%~dp0"
node --disable-warning=ExperimentalWarning indexar-zacatecas.js --desde=2016-11-18
echo.
echo Listo. Puedes cerrar esta ventana.
pause
