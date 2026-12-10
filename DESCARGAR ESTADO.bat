@echo off
rem Descarga al archivo local (carpeta LECHUZA_DATOS, en D:) 10 anos de listas de un estado.
rem Uso: DESCARGAR ESTADO.bat aguascalientes   (el nombre es el del modulo: aguascalientes.js, durango.js...)
rem Va de lo mas reciente a lo mas antiguo. Se puede cerrar y volver a abrir: retoma donde iba.
rem Normalmente lo abre solo el vigilante (tarea "Lechuza Legal - continuar descargas").
if "%~1"=="" (echo Falta el estado, por ejemplo: DESCARGAR ESTADO.bat aguascalientes & pause & exit /b 1)
title Lechuza Legal - descargando %~1
cd /d "%~dp0"
node --disable-warning=ExperimentalWarning indexar-estado.js --estado=%~1 --desde=2016-11-18
echo.
echo Listo. Puedes cerrar esta ventana.
