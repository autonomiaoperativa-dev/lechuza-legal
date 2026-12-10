// Descargador del archivo local para cualquier estado con módulo propio (aguascalientes.js, durango.js...).
// Guarda en el mismo archivo (lechuza.db, carpeta LECHUZA_DATOS) con el prefijo del estado (AGS-, DGO-...).
// Siempre con --estado=<nombre del módulo>, por ejemplo --estado=aguascalientes.
// Va de lo más reciente a lo más antiguo; se puede detener (Ctrl+C) y retomar después.
//
// Uso:
//   node indexar-estado.js --estado=X                      -> último año
//   node indexar-estado.js --estado=X --desde=2016-11-18   -> desde esa fecha
//   node indexar-estado.js --estado=X --dias=14            -> últimos 14 días (actualización)
//   node indexar-estado.js --estado=X --juzgados=1CZ,CFL   -> solo esos juzgados
// Las consultas van de 2 en 2 con pausa (lo controla F.js), para no saturar el servicio oficial.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as slp from './slp.js';
import * as indice from './indice.js';
import { DATOS } from './rutas.js';

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, v] = a.replace(/^--/, '').split('=');
  return [k, v ?? 'true'];
}));
// La actualización diaria (--dias) tiene su propio candado y estado, para poder correr mientras sigue
// una descarga grande.
const CLAVE = String(args.estado || '').toLowerCase();
if (!/^[a-z]+$/.test(CLAVE) || !fs.existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), CLAVE + '.js'))) {
  console.error('Falta --estado=<módulo> (por ejemplo --estado=aguascalientes).'); process.exit(1);
}
const F = await import('./' + CLAVE + '.js');
const DIARIO = !!args.dias;
const LOCK = path.join(DATOS, DIARIO ? `indexar-${CLAVE}-diario.lock` : `indexar-${CLAVE}.lock`);
const ESTADO = path.join(DATOS, DIARIO ? `indexar_estado_${CLAVE}_diario.json` : `indexar_estado_${CLAVE}.json`);
const LOG = path.join(DATOS, 'indexar.log');
fs.mkdirSync(DATOS, { recursive: true });

try {
  const pid = Number(fs.readFileSync(LOCK, 'utf8'));
  try { process.kill(pid, 0); console.error(`Ya hay un descargador de ${F.ESTADO} funcionando (proceso ${pid}).`); process.exit(1); } catch {}
  fs.unlinkSync(LOCK); // candado viejo de un proceso que ya no existe
} catch {}
// creación exclusiva: si dos arrancan en el mismo instante, solo uno gana
try { fs.writeFileSync(LOCK, String(process.pid), { flag: 'wx' }); } catch { console.error(`Ya hay un descargador de ${F.ESTADO} funcionando.`); process.exit(1); }
const quitarLock = () => { try { if (fs.readFileSync(LOCK, 'utf8') === String(process.pid)) fs.unlinkSync(LOCK); } catch {} };

const log = (m) => {
  const linea = `[${new Date().toLocaleString('es-MX', { timeZone: 'America/Mexico_City' })}] [${CLAVE}${DIARIO ? ' diario' : ''}] ${m}`;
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

// --juzgados=1CZ,CFL (con o sin el prefijo ZAC-)
const catalogo = await F.catalogo();
const juzgados = args.juzgados
  ? args.juzgados.split(',').map((c) => (F.es(c) ? c : F.PREFIJO + c))
  : catalogo.map((j) => j.codigo);
const db = await indice.abrir({ crear: true });

const dias = slp.diasHabiles(desde, hasta).reverse();
const ya = indice.cobertura(db, juzgados, desde, hasta);
const pendientes = [];
for (const f of dias) for (const j of juzgados) if (!ya.has(j + '|' + f) || (refrescarDesde && f >= refrescarDesde)) pendientes.push([j, f]);
const total = dias.length * juzgados.length;
log(`Inicio: ${juzgados.length} juzgados de ${F.ESTADO}, ${desde} a ${hasta} (${dias.length} días hábiles). ` +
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
    try { lista = await F.obtenerLista(codigo, fecha); } catch (e) { lista = { codigo, fecha, estado: 'error', detalle: e.message }; }
    if (lista.estado === 'error') {
      errores++;
      const n = (fallasSeguidas.get(codigo) || 0) + 1;
      fallasSeguidas.set(codigo, n);
      if (n === 5) { saltados.add(codigo); log(`${codigo} falló 5 veces seguidas (${lista.detalle}); se salta en esta vuelta.`); }
    } else {
      fallasSeguidas.set(codigo, 0);
      // Con muchos descargadores a la vez la base puede estar ocupada: se reintenta antes de darla por perdida
      for (let intento = 1; ; intento++) {
        try { indice.guardar(db, lista); break; } catch (e) {
          if (/locked|busy/i.test(e.message) && intento < 8) { await new Promise((s) => setTimeout(s, 2000 * intento)); continue; }
          errores++; log(`No se pudo guardar ${codigo} ${fecha}: ${e.message}`); break;
        }
      }
      if (lista.estado === 'ok') { ok++; acuerdos += lista.acuerdos.length; } else sin++;
    }
    hechas++;
    avance();
  }
};
guardarEstado();
await Promise.all(Array.from({ length: F.TRABAJADORES || 4 }, trabajador)); // cada módulo limita cuántas consultas van a la vez
guardarEstado(true);
log(`${detener ? 'Detenido' : 'Terminado'}: ${hechas.toLocaleString('es-MX')} revisadas (con lista ${ok}, sin lista ${sin}, errores ${errores}), ` +
  `${acuerdos.toLocaleString('es-MX')} acuerdos, en ${((Date.now() - t0) / 60000).toFixed(1)} min.` +
  (saltados.size ? ` Juzgados saltados por fallas del sitio oficial: ${[...saltados].join(', ')}.` : '') +
  (errores ? ' Lo que tuvo error se reintenta la próxima vez.' : ''));
db.close();
quitarLock();
process.exit(0);
