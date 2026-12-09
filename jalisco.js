// Fuente: Consejo de la Judicatura del Estado de Jalisco - "Extractos - Ciudad Judicial"
// https://cjj.gob.mx/bulletin
// La página oficial pide los acuerdos de un juzgado y una fecha a un servicio JSON:
//   https://api.cjj.gob.mx/bulletin/<servicio>?url=bulletin/<servicio>&judged=<CLAVE>&date=<AAAA-MM-DD>
// Tres grupos de juzgados (cada uno con su servicio y su prefijo en Lechuza Legal):
//   JAL-   zona metropolitana de Guadalajara (51)   zmg_date         catálogo: bulletin/zm_judges
//   JALF-  resto del estado, "foráneos" (47)         forean_date      catálogo: bulletin/foraneos_judges
//   JALP-  penal oral y ejecución (50)                penal_oral_date  catálogo: bulletin/penal_oral_judges
// No se incluyen: juzgados laborales (el servicio pide usuario y contraseña) y penales de Puente Grande
// del sistema anterior (no devolvieron acuerdos en las fechas probadas).
// El servicio es frágil: solo consultas completas, pocas a la vez y con pausa.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hoyMexico } from './slp.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const API = 'https://api.cjj.gob.mx/bulletin/';
export const PAGINA = 'https://cjj.gob.mx/bulletin';
export const PREFIJO = 'JAL-'; // compatibilidad: prefijo de Guadalajara
const UA = 'LechuzaLegal/0.1 (consulta de listas publicas)';

export const GRUPOS = {
  zmg: { prefijo: 'JAL-', servicio: 'zmg_date', archivo: 'jalisco_juzgados.json', nombre: 'Guadalajara' },
  foraneos: { prefijo: 'JALF-', servicio: 'forean_date', archivo: 'jalisco_foraneos.json', nombre: 'resto del estado' },
  penal: { prefijo: 'JALP-', servicio: 'penal_oral_date', archivo: 'jalisco_penal_oral.json', nombre: 'penal oral' },
};
const grupoDe = (codigo) => Object.entries(GRUPOS).find(([, g]) => String(codigo || '').startsWith(g.prefijo));
export const grupo = (codigo) => grupoDe(codigo)?.[0] || null;
export const esJalisco = (codigo) => !!grupoDe(codigo);
export const es = esJalisco;
export const ESTADO = 'Jalisco';
export const DESCRIPCION = 'Boletín judicial del Poder Judicial del Estado de Jalisco (Ciudad Judicial)';

const MATERIAS_ZMG = [
  [/^C\d/, 'Jalisco · Guadalajara · Civiles'],
  [/^(F\d|FNI|TQ4|XF1)/, 'Jalisco · Guadalajara · Familiares'],
  [/^(M|OM)\d/, 'Jalisco · Guadalajara · Mercantiles'],
];
const bonito = (s) => String(s || '').replace(/\s+/g, ' ').trim().replace('MERCATIL', 'MERCANTIL').replace('JUZAGDO', 'JUZGADO')
  .toLowerCase().replace(/(^|[\s(])\S/g, (c) => c.toUpperCase()).replace(/ (De|Del|La|Las|Los|Lo|En|Y|Para|Contra|A) /g, (m) => m.toLowerCase());

let CATALOGO = null;
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  const out = [];
  for (const [clave, g] of Object.entries(GRUPOS)) {
    let lista = [];
    try { lista = JSON.parse(await fs.readFile(path.join(DIR, 'fuentes', g.archivo), 'utf8')); } catch { continue; }
    for (const j of lista) {
      let materia;
      if (clave === 'zmg') materia = (MATERIAS_ZMG.find(([re]) => re.test(j.codigo)) || [, 'Jalisco · Guadalajara · Otros'])[1];
      else if (clave === 'foraneos') materia = 'Jalisco · Resto del estado (civiles y mixtos)';
      else materia = 'Jalisco · Penal oral y ejecución (solo expediente)';
      out.push({ materia_id: 100, materia, juzgado: bonito(j.juzgado) + (clave === 'zmg' ? ' (Gdl.)' : ''), codigo: g.prefijo + j.codigo, estado: 'Jalisco' });
    }
  }
  // el resto del estado, por municipio
  return (CATALOGO = out.sort((a, b) => a.materia === b.materia && a.materia.includes('Resto') ? a.juzgado.localeCompare(b.juzgado, 'es') : 0));
}

// Fila de espera propia: como máximo 2 consultas a la vez y 300 ms entre una y otra.
const MAX = 2, PAUSA = 300;
let enCurso = 0, ultimo = 0;
const fila = [];
async function turno() {
  if (enCurso >= MAX) await new Promise((r) => fila.push(r));
  enCurso++;
  const espera = PAUSA - (Date.now() - ultimo);
  ultimo = Date.now() + Math.max(0, espera);
  if (espera > 0) await new Promise((r) => setTimeout(r, espera));
}
function liberar() { enCurso--; const s = fila.shift(); if (s) s(); }

const titulo = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const ddmmaaaa = (s) => String(s || '').slice(0, 10).split('-').reverse().join('/');

// Algunos juzgados (FNI, XF1) siempre responden "No fue posible procesar la consulta". Si un juzgado
// responde así 3 veces seguidas, durante 30 minutos ya no se le pregunta: se informa el error al
// instante. Así una búsqueda larga no se queda minutos esperando respuestas que nunca llegan.
const RECHAZOS = new Map(); // codigo -> { seguidos, hasta, motivo }
const PAUSA_RECHAZO_MS = 30 * 60000;

// Un acuerdo del servicio oficial -> formato común de Lechuza Legal
function convertir(a, clave) {
  const actor = titulo(a.act_names), demandado = titulo(a.dem_names);
  const partes = [actor, demandado].filter(Boolean).join(' vs ');
  let extracto, clase;
  if (clave === 'zmg') { extracto = titulo(a.BOLETIN); clase = extracto; }
  else if (clave === 'foraneos') { extracto = titulo(a.BOLETIN2 || a.OBSERVACIONES); clase = titulo(a.BOLETIN3 || a.EXTRACTO) || extracto; }
  else { extracto = titulo(a.BOLETIN2); clase = titulo(a.BOLETIN3) || extracto; }
  const fpro = a.FCH_PRO || a.FECHA_PROMOCION;
  const texto = [
    `Expediente: ${titulo(a.EXP)}`,
    a.DESCRIP ? `Juicio: ${titulo(a.DESCRIP)}` : '',
    a.TIPO && clave === 'penal' ? `Tipo: ${titulo(a.TIPO)}` : '',
    actor ? `Actor: ${actor}` : '',
    demandado ? `Demandado: ${demandado}` : '',
    `Acuerdo: ${extracto}`,
    fpro ? `Fecha de promoción: ${ddmmaaaa(fpro)}` : '',
  ].filter(Boolean).join('\n');
  const m = String(a.EXP || '').match(/(\d+)\s*\/\s*(\d{4})/);
  return {
    expediente: m ? `${parseInt(m[1], 10)}/${m[2]}` : null,
    tipo_juicio: titulo(a.DESCRIP) || null,
    clase: (clase || '').slice(0, 80) || null,
    partes: partes || (clave === 'penal' ? '(las listas penales no publican nombres)' : ''),
    texto,
  };
}

// Las listas de los últimos 3 días pueden completarse más tarde: no se guardan en el archivo.
// Devuelve la última fecha que sí se guarda.
export const limiteGuardado = () => new Date(Date.parse(hoyMexico() + 'T12:00:00Z') - 3 * 864e5).toISOString().slice(0, 10);
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;

// Devuelve una "lista" con el mismo formato que slp.obtenerLista, para que la búsqueda y el
// archivo local la traten igual.
export async function obtenerLista(codigo, fecha) {
  const [clave, g] = grupoDe(codigo) || [];
  if (!g) return { codigo, fecha, url: PAGINA, estado: 'error', detalle: 'juzgado de Jalisco desconocido' };
  const juz = codigo.slice(g.prefijo.length);
  const url = `${API}${g.servicio}?url=bulletin/${g.servicio}&judged=${encodeURIComponent(juz)}&date=${fecha}`;
  // La lista del día de hoy puede seguir creciendo: no se guarda. Las de los días anteriores sí; la
  // actualización diaria (indexar-jalisco.js --dias) vuelve a bajar los últimos 5 días por si cambiaron.
  const base = { codigo, fecha, url: PAGINA, noGuardar: fecha >= hoyMexico() };
  const rech = RECHAZOS.get(codigo);
  if (rech && rech.hasta > Date.now()) return { ...base, estado: 'error', detalle: rech.motivo + ' (este juzgado no responde en el sitio oficial)' };
  let ultimoError = '';
  for (let intento = 1; intento <= 2; intento++) {
    await turno();
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(60000) });
      if (!r.ok) { ultimoError = `HTTP ${r.status}`; continue; }
      const j = await r.json();
      if (String(j.success) !== '1' || !Array.isArray(j.data)) {
        if (typeof j.data === 'string') {
          // respuesta explícita del servicio: reintentar no cambia nada
          const motivo = `el sitio oficial de Jalisco respondió: "${j.data.slice(0, 120)}"`;
          const n = (RECHAZOS.get(codigo)?.seguidos || 0) + 1;
          RECHAZOS.set(codigo, { seguidos: n, hasta: n >= 3 ? Date.now() + PAUSA_RECHAZO_MS : 0, motivo });
          return { ...base, estado: 'error', detalle: motivo };
        }
        ultimoError = 'respuesta inesperada del servicio de Jalisco';
        continue;
      }
      RECHAZOS.delete(codigo);
      if (!j.data.length) return { ...base, estado: 'sin_lista', detalle: 'Sin acuerdos publicados ese día' };
      return { ...base, estado: 'ok', paginas: null, acuerdos: j.data.map((a) => convertir(a, clave)), descargado: new Date().toISOString() };
    } catch (e) {
      ultimoError = e.name === 'TimeoutError' ? 'el servicio de Jalisco tardó demasiado' : e.message;
    } finally { liberar(); }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return { ...base, estado: 'error', detalle: ultimoError };
}
