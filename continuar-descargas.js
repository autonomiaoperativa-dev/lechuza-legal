// Vigilante de descargas: lo corre la tarea de Windows "Lechuza Legal - continuar descargas" cada 20 minutos
// y al iniciar sesión. Para cada descarga grande de fuentes/descargas.json (en orden):
//   - si está corriendo (su candado apunta a un proceso vivo), no hace nada;
//   - si se cayó o no ha empezado, la vuelve a abrir en una ventana minimizada (retoma donde iba);
//   - si ya terminó, la marca como lista y no la vuelve a abrir.
// Nunca abre más de "a_la_vez" descargas grandes al mismo tiempo. Uso: node continuar-descargas.js [--prueba]
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DATOS } from './rutas.js';

const APP = path.dirname(fileURLToPath(import.meta.url));
const PRUEBA = process.argv.includes('--prueba');
const conf = JSON.parse(fs.readFileSync(path.join(APP, 'fuentes', 'descargas.json'), 'utf8'));
const MEMORIA = path.join(DATOS, 'vigilante_descargas.json');
const LOG = path.join(DATOS, 'indexar.log');
const memoria = (() => { try { return JSON.parse(fs.readFileSync(MEMORIA, 'utf8')); } catch { return { listas: {} }; } })();

const log = (m) => {
  const linea = `[${new Date().toLocaleString('es-MX', { timeZone: 'America/Mexico_City' })}] [vigilante] ${m}`;
  console.log(linea);
  if (!PRUEBA) fs.appendFileSync(LOG, linea + '\n');
};
const leer = (f) => { try { return JSON.parse(fs.readFileSync(path.join(DATOS, f), 'utf8')); } catch { return null; } };
const vivo = (lock) => {
  try { const pid = Number(fs.readFileSync(path.join(DATOS, lock), 'utf8')); process.kill(pid, 0); return pid; } catch { return 0; }
};
// Terminó de verdad: la última vuelta cubrió hasta la fecha objetivo y ya casi no quedaba nada pendiente
// (lo poco que queda son juzgados que el sitio oficial siempre rechaza).
const terminada = (e, d) => e && !e.corriendo && e.desde <= (d.desde || conf.desde_objetivo) && e.hechas >= e.pendientes_al_inicio &&
  e.pendientes_al_inicio <= Math.max(100, 0.02 * (e.total_rango || 0));

// Estados con descargador genérico: solo traen "modulo" (aguascalientes, durango...)
for (const d of conf.descargas) {
  if (!d.modulo) continue;
  d.nombre ||= d.modulo;
  d.bat ||= 'DESCARGAR ESTADO.bat';
  d.arg = d.desde ? `${d.modulo} ${d.desde}` : d.modulo;
  d.estado ||= `indexar_estado_${d.modulo}.json`;
  d.lock ||= `indexar-${d.modulo}.lock`;
}
let corriendo = 0;
const porAbrir = [];
for (const d of conf.descargas) {
  if (memoria.listas[d.nombre]) continue;
  const pid = vivo(d.lock);
  if (pid) { corriendo++; continue; }
  const e = leer(d.estado);
  if (terminada(e, d)) {
    memoria.listas[d.nombre] = new Date().toISOString();
    log(`${d.nombre}: descarga de 10 años terminada; ya no se vuelve a abrir (la actualización diaria la mantiene al día).`);
    continue;
  }
  porAbrir.push({ d, motivo: !e ? 'no había empezado' : e.corriendo ? 'se había detenido sin terminar' : 'le falta una vuelta' });
}
for (const { d, motivo } of porAbrir) {
  if (corriendo >= conf.a_la_vez) break;
  if (!fs.existsSync(path.join(APP, d.bat))) { log(`${d.nombre}: no existe ${d.bat}`); continue; }
  log(`${d.nombre}: ${motivo}; la abro otra vez (${d.bat}).`);
  if (!PRUEBA) {
    spawn('cmd.exe', ['/c', 'start', `"Lechuza Legal - ${d.nombre}"`, '/min', `"${path.join(APP, d.bat)}"`, ...(d.arg ? [d.arg] : [])],
      { cwd: APP, detached: true, stdio: 'ignore', windowsVerbatimArguments: true, windowsHide: true }).unref();
  }
  corriendo++;
}
if (!PRUEBA) fs.writeFileSync(MEMORIA, JSON.stringify({ ...memoria, revisado: new Date().toISOString(), corriendo }, null, 2));
else console.log({ corriendo, porAbrir: porAbrir.map((x) => x.d.nombre), listas: memoria.listas });
