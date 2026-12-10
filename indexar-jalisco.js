// Descargador del archivo local para Jalisco (51 juzgados de la Zona Metropolitana de Guadalajara).
// Guarda en el mismo archivo (lechuza.db, carpeta LECHUZA_DATOS) con códigos JAL-xxx.
// Va de lo más reciente a lo más antiguo; se puede detener (Ctrl+C) y retomar después.
//
// Uso:
//   node indexar-jalisco.js                     -> último año
//   node indexar-jalisco.js --desde=2025-01-01  -> desde esa fecha
//   node indexar-jalisco.js --dias=14           -> últimos 14 días (actualización)
//   node indexar-jalisco.js --juzgados=C01,F03  -> solo esos juzgados
// Las consultas van de 2 en 2 con pausa (lo controla jalisco.js), para no saturar el servicio oficial.
import fs from 'node:fs';
import path from 'node:path';
import * as slp from './slp.js';
import * as jalisco from './jalisco.js';
import * as indice from './indice.js';
import { DATOS } from './rutas.js';

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, v] = a.replace(/^--/, '').split('=');
  return [k, v ?? 'true'];
}));
// La actualización diaria (--dias) tiene su propio candado y estado, para poder correr mientras sigue
// una descarga grande.
const DIARIO = !!args.dias;
const LOCK = path.join(DATOS, DIARIO ? 'indexar-jalisco-diario.lock' : 'indexar-jalisco.lock');
const ESTADO = path.join(DATOS, DIARIO ? 'indexar_estado_jalisco_diario.json' : 'indexar_estado_jalisco.json');
const LOG = path.join(DATOS, 'indexar.log');
fs.mkdirSync(DATOS, { recursive: true });

try {
  const pid = Number(fs.readFileSync(LOCK, 'utf8'));
  try { process.kill(pid, 0); console.error(`Ya hay un descargador de Jalisco funcionando (proceso ${pid}).`); process.exit(1); } catch {}
} catch {}
fs.writeFileSync(LOCK, String(process.pid));
const quitarLock = () => { try { if (fs.readFileSync(LOCK, 'utf8') === String(process.pid)) fs.unlinkSync(LOCK); } catch {} };

const log = (m) => {
  const linea = `[${new Date().toLocaleString('es-MX', { timeZone: 'America/Mexico_City' })}] [jalisco${DIARIO ? ' diario' : ''}] ${m}`;
  console.log(linea);
  fs.appendFileSync(LOG, linea + '\n');
};

const hoy = slp.hoyMexico();
const restar = (dias) => new Date(Date.parse(hoy + 'T12:00:00Z') - dias * 864e5).toISOString().slice(0, 10);
let desde = args.desde || (args.dias ? restar(Number(args.dias)) : `${Number(hoy.slice(0, 4)) - 1}${hoy.slice(4)}`);
// Hasta ayer (la lista de hoy puede seguir creciendo). En la actualización diaria los últimos 5 días se
// vuelven a bajar aunque ya estén guardados, por si el sitio oficial los completó después.
const hasta = restar(1);
const refrescarDesde = DIARIO ? restar(5) : null;

// --grupos=zmg,foraneos,penal (por defecto todos); --juzgados=JAL-C01,JALF-VA1 (códigos completos;
// sin prefijo se entiende Guadalajara)
const catalogo = await jalisco.catalogo();
const grupos = String(args.grupos || 'zmg,foraneos,penal').split(',').map((s) => s.trim()).filter((g) => jalisco.GRUPOS[g]);
const juzgados = args.juzgados
  ? args.juzgados.split(',').map((c) => (jalisco.esJalisco(c) ? c : jalisco.PREFIJO + c))
  : catalogo.map((j) => j.codigo).filter((c) => grupos.includes(jalisco.grupo(c)));
const db = await indice.abrir({ crear: true });

const dias = slp.diasHabiles(desde, hasta).reverse();
const ya = indice.cobertura(db, juzgados, desde, hasta);
const pendientes = [];
for (const f of dias) for (const j of juzgados) if (!ya.has(j + '|' + f) || (refrescarDesde && f >= refrescarDesde)) pendientes.push([j, f]);
const total = dias.length * juzgados.length;
log(`Inicio: ${juzgados.length} juzgados de Jalisco (${grupos.join(", ")}), ${desde} a ${hasta} (${dias.length} días hábiles). ` +
  `Ya guardadas: ${(total - pendientes.length).toLocaleString('es-MX')}. Por descargar: ${pendientes.length.toLocaleString('es-MX')}.`);

let hechas = 0, ok = 0, sin = 0, errores = 0, acuerdos = 0;
const fallasSeguidas = new Map(); // juzgado -> errores seguidos; a los 5 se salta en esta vuelta
const saltados = new Set();
const t0 = Date.now();
let detener = false;
const guardarEstado = (fin = false) => {
  const seg = (Date.now() - t0) / 1000;
  const ritmo = hechas / Math.max(seg, 1);
  const faltan = pendientes.length - hechas;
  const e = {
    corriendo: !fin, pid: process.pid, desde, hasta, juzgados: juzgados.length,
    total_rango: total, pendientes_al_inicio: pendientes.length, hechas, ok, sin_lista: sin, errores, acuerdos,
    juzgados_saltados: [...saltados],
    por_minuto: Math.round(ritmo * 60), faltan, eta_horas: ritmo > 0 ? +(faltan / ritmo / 3600).toFixed(1) : null,
    fecha_en_curso: pendientes[Math.min(hechas, pendientes.length - 1)]?.[1] || null,
    actualizado: new Date().toISOString(),
  };
  fs.writeFileSync(ESTADO, JSON.stringify(e, null, 2));
  return e;
};
const parar = () => { if (!detener) { detener = true; log('Deteniendo… (se puede retomar después)'); } };
process.on('SIGINT', parar);
process.on('SIGTERM', parar);

let siguiente = 0;
// Avance cada 200 listas. Se compara con ">=" y no con "% 200": si el número 200, 400… caía justo en un
// juzgado saltado (con 50 juzgados por día siempre cae en el mismo), el aviso nunca se escribía.
let proximoAviso = 200;
const avance = () => {
  if (hechas < proximoAviso) return;
  proximoAviso = hechas - (hechas % 200) + 200;
  const e = guardarEstado();
  log(`${hechas.toLocaleString('es-MX')}/${pendientes.length.toLocaleString('es-MX')} · va en ${e.fecha_en_curso} · ` +
    `${e.por_minuto}/min · faltan ~${e.eta_horas} h · con lista ${ok}, sin lista ${sin}, errores ${errores}, acuerdos ${acuerdos.toLocaleString('es-MX')}`);
};
const trabajador = async () => {
  while (!detener && siguiente < pendientes.length) {
    const [codigo, fecha] = pendientes[siguiente++];
    if (saltados.has(codigo)) { hechas++; errores++; avance(); continue; }
    let lista;
    try { lista = await jalisco.obtenerLista(codigo, fecha); } catch (e) { lista = { codigo, fecha, estado: 'error', detalle: e.message }; }
    if (lista.estado === 'error') {
      errores++;
      const n = (fallasSeguidas.get(codigo) || 0) + 1;
      fallasSeguidas.set(codigo, n);
      if (n === 5) { saltados.add(codigo); log(`${codigo} falló 5 veces seguidas (${lista.detalle}); se salta en esta vuelta.`); }
    } else {
      fallasSeguidas.set(codigo, 0);
      for (let intento = 1; ; intento++) { try { indice.guardar(db, lista); break; } catch (e) { if (/locked|busy/i.test(e.message) && intento < 8) { await new Promise((s) => setTimeout(s, 2000 * intento)); continue; } errores++; log(`No se pudo guardar ${codigo} ${fecha}: ${e.message}`); break; } }
      if (lista.estado === 'ok') { ok++; acuerdos += lista.acuerdos.length; } else sin++;
    }
    hechas++;
    avance();
  }
};
guardarEstado();
await Promise.all(Array.from({ length: 4 }, trabajador)); // jalisco.js deja pasar solo 2 consultas a la vez
guardarEstado(true);
log(`${detener ? 'Detenido' : 'Terminado'}: ${hechas.toLocaleString('es-MX')} revisadas (con lista ${ok}, sin lista ${sin}, errores ${errores}), ` +
  `${acuerdos.toLocaleString('es-MX')} acuerdos, en ${((Date.now() - t0) / 60000).toFixed(1)} min.` +
  (saltados.size ? ` Juzgados saltados por fallas del sitio oficial: ${[...saltados].join(', ')}.` : '') +
  (errores ? ' Lo que tuvo error se reintenta la próxima vez.' : ''));
db.close();
quitarLock();
process.exit(0);
