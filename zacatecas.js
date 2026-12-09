// Fuente: Poder Judicial del Estado de Zacatecas - "Consulta de listas de acuerdos"
// https://www.tsjzac.gob.mx/consulta_acuerdos.html
// La página oficial pide los acuerdos de un juzgado y una fecha a un servicio JSON:
//   https://apps.pjzac.gob.mx/AdministracionTSJ/ListaAcuerdos/ConsultaAcuerdos1ra_x_fecha?clave=<CLAVE>&fecha=<AAAA-MM-DD>
// Catálogo de juzgados (64, primera instancia, todo el estado): .../ListaAcuerdos/GetAreas?instancia=1,
// guardado en fuentes/zacatecas_juzgados.json. En Lechuza Legal sus códigos llevan el prefijo ZAC-.
// Cada acuerdo trae expediente, promovente (quien presentó el escrito; NO trae actor y demandado),
// tipo de juicio y una síntesis del acuerdo. Un día sin lista (o un juzgado sin acuerdos) devuelve [].
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hoyMexico } from './slp.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const API = 'https://apps.pjzac.gob.mx/AdministracionTSJ/ListaAcuerdos/ConsultaAcuerdos1ra_x_fecha';
export const PAGINA = 'https://www.tsjzac.gob.mx/consulta_acuerdos.html';
export const ESTADO = 'Zacatecas';
export const DESCRIPCION = 'Listas de acuerdos del Poder Judicial del Estado de Zacatecas';
export const PREFIJO = 'ZAC-';
const UA = 'LechuzaLegal/0.1 (consulta de listas publicas)';

// Un solo grupo (mismo servicio para todo el estado). Se deja con la misma forma que en jalisco.js.
export const GRUPOS = { zac: { prefijo: PREFIJO, nombre: 'todo el estado' } };
export const es = (codigo) => String(codigo || '').startsWith(PREFIJO);
export const esZacatecas = es;
export const grupo = (codigo) => (es(codigo) ? 'zac' : null);

// Agrupación para la pantalla: capital por materia, Fresnillo y los juzgados mixtos del resto del estado
function materiaDe(codigo, nombre) {
  if (/^Fresnillo/i.test(nombre) || codigo === 'JCNF') return 'Zacatecas · Fresnillo';
  if (/mixto|Te[uú]l/i.test(nombre)) return 'Zacatecas · Juzgados mixtos (resto del estado)';
  if (/Civil/i.test(nombre)) return 'Zacatecas · Capital · Civiles';
  if (/Familiar/i.test(nombre)) return 'Zacatecas · Capital · Familiares';
  if (/Mercantil/i.test(nombre)) return 'Zacatecas · Capital · Mercantiles';
  return 'Zacatecas · Capital · Penales, adolescentes y laboral';
}
const ACENTOS = [[/\bRio\b/g, 'Río'], [/\bConcepcion\b/g, 'Concepción'], [/\bNochistlan\b/g, 'Nochistlán'], [/\bValparaiso\b/g, 'Valparaíso'],
  [/\bGonzalez\b/g, 'González'], [/\bEjecucion\b/g, 'Ejecución'], [/\bRegión\b/g, 'región'], [/ -sur/i, '-Sur']];
const bonito = (s) => {
  let t = String(s || '').replace(/\s+/g, ' ').trim().toLowerCase()
    .replace(/(^|[\s(-])\S/g, (c) => c.toUpperCase()).replace(/ (De|Del|La|Las|Los|En|Y) /g, (m) => m.toLowerCase())
    .replace(/\b(\d)(O|Ro|Er)\b/g, (m, n, s2) => n + s2.toLowerCase());
  for (const [re, b] of ACENTOS) t = t.replace(re, b);
  if (/^Te[uú]l/.test(t) && !/mixto/i.test(t)) t += ' (Mixto)';
  return t;
};

const ORDEN = ['Zacatecas · Capital · Civiles', 'Zacatecas · Capital · Familiares', 'Zacatecas · Capital · Mercantiles',
  'Zacatecas · Capital · Penales, adolescentes y laboral', 'Zacatecas · Fresnillo', 'Zacatecas · Juzgados mixtos (resto del estado)'];
let CATALOGO = null;
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  let lista = [];
  try { lista = JSON.parse(await fs.readFile(path.join(DIR, 'fuentes', 'zacatecas_juzgados.json'), 'utf8')); } catch { return (CATALOGO = []); }
  const out = lista.map((j) => ({ materia_id: 200, materia: materiaDe(j.codigo, j.juzgado), juzgado: bonito(j.juzgado), codigo: PREFIJO + j.codigo, estado: ESTADO }));
  const mixtos = ORDEN[ORDEN.length - 1];
  return (CATALOGO = out.sort((a, b) => ORDEN.indexOf(a.materia) - ORDEN.indexOf(b.materia)
    || (a.materia === mixtos ? a.juzgado.localeCompare(b.juzgado, 'es') : 0)));
}
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;

// Fila de espera propia: como máximo 2 consultas a la vez y 250 ms entre una y otra.
const MAX = 2, PAUSA = 250;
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

const limpio = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// Un acuerdo del servicio oficial -> formato común de Lechuza Legal
function convertir(a) {
  const exp = limpio(a.num_expediente), promovente = limpio(a.Promovente), juicio = limpio(a.Juicio), sintesis = limpio(a.Sintesis_acuerdo);
  const m = exp.match(/(\d+)\s*\/\s*(\d{4})/);
  return {
    expediente: m ? `${parseInt(m[1], 10)}/${m[2]}` : null,
    tipo_juicio: juicio || null,
    clase: sintesis.slice(0, 80) || null,
    partes: promovente ? `Promovente: ${promovente}` : '',
    texto: [`Expediente: ${exp}`, juicio ? `Juicio: ${juicio}` : '', promovente ? `Promovente: ${promovente}` : '', `Acuerdo: ${sintesis}`]
      .filter(Boolean).join('\n'),
  };
}

// Las listas de los últimos días pueden completarse más tarde (la actualización diaria las vuelve a bajar).
export const limiteGuardado = () => new Date(Date.parse(hoyMexico() + 'T12:00:00Z') - 3 * 864e5).toISOString().slice(0, 10);

// Devuelve una "lista" con el mismo formato que slp.obtenerLista, para que la búsqueda y el archivo
// local la traten igual. La lista de hoy no se guarda (puede seguir creciendo).
export async function obtenerLista(codigo, fecha) {
  if (!es(codigo)) return { codigo, fecha, url: PAGINA, estado: 'error', detalle: 'juzgado de Zacatecas desconocido' };
  const clave = codigo.slice(PREFIJO.length);
  const url = `${API}?clave=${encodeURIComponent(clave)}&fecha=${fecha}`;
  const base = { codigo, fecha, url: PAGINA, noGuardar: fecha >= hoyMexico() };
  let ultimoError = '';
  for (let intento = 1; intento <= 2; intento++) {
    await turno();
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(60000) });
      if (!r.ok) { ultimoError = `HTTP ${r.status}`; continue; }
      const j = await r.json();
      if (!Array.isArray(j)) { ultimoError = 'respuesta inesperada del servicio de Zacatecas'; continue; }
      if (!j.length) return { ...base, estado: 'sin_lista', detalle: 'Sin acuerdos publicados ese día' };
      return { ...base, estado: 'ok', paginas: null, acuerdos: j.map(convertir), descargado: new Date().toISOString() };
    } catch (e) {
      ultimoError = e.name === 'TimeoutError' ? 'el servicio de Zacatecas tardó demasiado' : e.message;
    } finally { liberar(); }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return { ...base, estado: 'error', detalle: ultimoError };
}
