@echo off
rem Actualizacion diaria del archivo local de Lechuza Legal (la ejecuta Windows a las 9:00).
rem 1) Baja las listas de las ultimas 2 semanas que falten. Lo ya guardado no se vuelve a bajar.
rem 1b) Lo mismo para todos los juzgados de Jalisco (Guadalajara, resto del estado y penal; repite los ultimos 5 dias).
rem 1c) Lo mismo para los 64 juzgados de Zacatecas (repite los ultimos 5 dias).
rem 1d) Lo mismo para los 203 juzgados y salas de Tamaulipas (repite los ultimos 5 dias).
rem 1e) Lo mismo para los demas estados (Aguascalientes y los que se agreguen; lista en fuentes\descargas.json).
rem 2) Actualiza los listados publicos del SAT (69-B y 69) si el SAT los cambio.
rem 3) Revisa las alertas (expedientes y nombres) y envia los correos de novedades.
rem El registro queda en indexar.log, dentro de la carpeta de datos (data\ o la indicada en .env).
cd /d "%~dp0"
if not exist node_modules call npm install >nul 2>nul
node --disable-warning=ExperimentalWarning indexar.js --dias=14 --descargas=2 >nul 2>&1
node --disable-warning=ExperimentalWarning indexar-jalisco.js --dias=14 >nul 2>&1
node --disable-warning=ExperimentalWarning indexar-zacatecas.js --dias=14 >nul 2>&1
node --disable-warning=ExperimentalWarning indexar-tamaulipas.js --dias=14 >nul 2>&1
node --disable-warning=ExperimentalWarning actualizar-estados.js >nul 2>&1
node --disable-warning=ExperimentalWarning sat.js >nul 2>&1
node --disable-warning=ExperimentalWarning revisar-alertas.js >nul 2>&1
