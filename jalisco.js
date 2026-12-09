// Fuente: Consejo de la Judicatura del Estado de Jalisco - "Extractos - Ciudad Judicial"
// https://cjj.gob.mx/bulletin  (51 juzgados de la Zona Metropolitana de Guadalajara)
// La página oficial pide los acuerdos de un juzgado y una fecha a este servicio JSON:
//   https://api.cjj.gob.mx/bulletin/zmg_date?url=bulletin/zmg_date&judged=<CLAVE>&date=<AAAA-MM-DD>
// El servicio es frágil: solo consultas completas, pocas a la vez y con pausa.
// En Lechuza Legal los juzgados de Jalisco llevan el prefijo "JAL-" (JAL-C01, JAL-F03...).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hoyMexico } from './slp.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const API = 'https://api.cjj.gob.mx/bulletin/zmg_date?url=bulletin/zmg_date';
export const PAGINA = 'https://cjj.gob.mx/bulletin';
export const PREFIJO = 'JAL-';
const UA = 'LechuzaLegal/0.1 (consulta de listas publicas)';

export const esJalisco = (codigo) => String(codigo || '').startsWith(PREFIJO);

const MATERIAS = [
  [/^C\d/, 'Jalisco (Guadalajara) - Civiles'],
  [/^(F\d|FNI|TQ4|XF1)/, 'Jalisco (Guadalajara) - Familiares'],
  [/^(M|OM)\d/, 'Jalisco (Guadalajara) - Mercantiles'],
];
let CATALOGO = null;
export async function catalogo() {
  if (!CATALOGO) {
    const lista = JSON.parse(await fs.readFile(path.join(DIR, 'fuentes', 'jalisco_juzgados.json'), 'utf8'));
    CATALOGO = lista.map((j) => {
      const materia = (MATERIAS.find(([re]) => re.test(j.codigo)) || [, 'Jalisco (Guadalajara) - Otros'])[1];
      const nombre = j.juzgado.replace(/\s+/g, ' ').replace('MERCATIL', 'MERCANTIL').toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
      return { materia_id: 100, materia, juzgado: nombre + ' (Gdl.)', codigo: PREFIJO + j.codigo, estado: 'Jalisco' };
    });
  }
  return CATALOGO;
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

// Algunos juzgados (FNI, XF1) siempre responden "No fue posible procesar la consulta". Si un juzgado
// responde así 3 veces seguidas, durante 30 minutos ya no se le pregunta: se informa el error al
// instante. Así una búsqueda de un año no se queda minutos esperando respuestas que nunca llegan.
const RECHAZOS = new Map(); // codigo -> { seguidos, hasta, motivo }
const PAUSA_RECHAZO_MS = 30 * 60000;

// Devuelve una "lista" con el mismo formato que slp.obtenerLista, para que la búsqueda y el
// archivo local la traten igual.
export async function obtenerLista(codigo, fecha) {
  const clave = codigo.slice(PREFIJO.length);
  const url = `${API}&judged=${encodeURIComponent(clave)}&date=${fecha}`;
  // Las listas de los últimos días pueden completarse más tarde: no se guardan en el archivo.
  const limite = new Date(Date.parse(hoyMexico() + 'T12:00:00Z') - 3 * 864e5).toISOString().slice(0, 10);
  const base = { codigo, fecha, url: PAGINA, noGuardar: fecha > limite };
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
      const acuerdos = j.data.map((a) => {
        const actor = titulo(a.act_names), demandado = titulo(a.dem_names);
        const partes = [actor, demandado].filter(Boolean).join(' vs ');
        const extracto = titulo(a.BOLETIN);
        const texto = [
          `Expediente: ${titulo(a.EXP)}`,
          a.DESCRIP ? `Juicio: ${titulo(a.DESCRIP)}` : '',
          actor ? `Actor: ${actor}` : '',
          demandado ? `Demandado: ${demandado}` : '',
          `Acuerdo: ${extracto}`,
          a.FCH_PRO ? `Fecha de promoción: ${String(a.FCH_PRO).slice(0, 10).split('-').reverse().join('/')}` : '',
        ].filter(Boolean).join('\n');
        const m = String(a.EXP || '').match(/(\d+)\s*\/\s*(\d{4})/);
        return {
          expediente: m ? `${parseInt(m[1], 10)}/${m[2]}` : null,
          tipo_juicio: titulo(a.DESCRIP) || null,
          clase: extracto.slice(0, 80) || null,
          partes, texto,
        };
      });
      return { ...base, estado: 'ok', paginas: null, acuerdos, descargado: new Date().toISOString() };
    } catch (e) {
      ultimoError = e.name === 'TimeoutError' ? 'el servicio de Jalisco tardó demasiado' : e.message;
    } finally { liberar(); }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return { ...base, estado: 'error', detalle: ultimoError };
}
