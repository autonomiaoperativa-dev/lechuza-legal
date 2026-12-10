// Actualización diaria de los estados con descargador genérico (indexar-estado.js): baja los últimos 14 días
// de cada uno (y repite los últimos 5 por si el sitio oficial los completó). La corre ACTUALIZAR ARCHIVO.bat a las 9:00.
// Cada estado es un sitio distinto, así que van hasta 4 a la vez. Lista: fuentes/descargas.json (los que tienen "modulo").
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const APP = path.dirname(fileURLToPath(import.meta.url));
const conf = JSON.parse(fs.readFileSync(path.join(APP, 'fuentes', 'descargas.json'), 'utf8'));
const pendientes = conf.descargas.filter((d) => d.modulo).map((d) => d.modulo);
const A_LA_VEZ = 4;
const correr = (m) => new Promise((ok) => {
  const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'indexar-estado.js', `--estado=${m}`, '--dias=14'],
    { cwd: APP, stdio: 'ignore', windowsHide: true });
  p.on('exit', ok); p.on('error', ok);
});
await Promise.all(Array.from({ length: A_LA_VEZ }, async () => { while (pendientes.length) await correr(pendientes.shift()); }));
