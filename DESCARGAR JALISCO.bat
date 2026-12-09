@echo off
rem Descarga al archivo local (carpeta LECHUZA_DATOS, en D:) el ultimo año de listas de los
rem 51 juzgados de Guadalajara. Se puede cerrar y volver a abrir: retoma donde iba.
title Lechuza Legal - descargando Jalisco
cd /d "%~dp0"
node --disable-warning=ExperimentalWarning indexar-jalisco.js %*
echo.
echo Listo. Puedes cerrar esta ventana.
pause
