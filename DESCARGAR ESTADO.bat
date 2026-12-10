@echo off
rem Descarga al archivo local (carpeta LECHUZA_DATOS, en D:) 10 anos de listas de un estado.
rem Uso: DESCARGAR ESTADO.bat aguascalientes [fecha inicial]   (el nombre es el del modulo: aguascalientes.js, durango.js...)
rem Sin fecha inicial empieza el 18/11/2016 (10 anos). Algunos estados guardan menos historia (ver fuentes\descargas.json).
rem Va de lo mas reciente a lo mas antiguo. Se puede cerrar y volver a abrir: retoma donde iba.
rem Normalmente lo abre solo el vigilante (tarea "Lechuza Legal - continuar descargas").
if "%~1"=="" (echo Falta el estado, por ejemplo: DESCARGAR ESTADO.bat aguascalientes & pause & exit /b 1)
title Lechuza Legal - descargando %~1
cd /d "%~dp0"
set DESDE=%~2
if "%DESDE%"=="" set DESDE=2016-11-18
node --disable-warning=ExperimentalWarning indexar-estado.js --estado=%~1 --desde=%DESDE%
echo.
echo Listo. Puedes cerrar esta ventana.
