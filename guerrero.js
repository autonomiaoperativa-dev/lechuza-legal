// Fuente: Tribunal Superior de Justicia del Estado de Guerrero - Listas de acuerdos de primera instancia
// https://listadeacuerdos.tsj-guerrero.gob.mx/ (sin captcha, sin robots.txt). Formulario en cascada: ramo (IdRamo),
// distrito (select1), juzgado (select2), secretaría (select3) y, en juzgados mixtos, materia (select4); se manda POST a
// la misma página con fechaId=AAAA-MM-DD y devuelve una tabla: expediente, juicio (con el sentido del acuerdo entre
// paréntesis) y secretaría. El sitio OMITE los nombres de las partes (ley local de datos personales) y avisa que la
// información "no es oficial". Historia desde 2019. Los menús vienen de cargar-select.php (GET); catálogo (71 juzgados,
// con sus secretarías y materias): fuentes/guerrero_juzgados.json. Código GRO-<ramo>_<distrito>_<juzgado>.
import { UA, limpio, crearFila, leerCatalogo, bonito, acuerdo, limiteGuardado, hoyMexico } from './fuente-base.js';

const BASE = 'https://listadeacuerdos.tsj-guerrero.gob.mx/';
export const PAGINA = BASE;
export const ESTADO = 'Guerrero';
export const DESCRIPCION = 'Listas de acuerdos de primera instancia del Tribunal Superior de Justicia del Estado de Guerrero';
export const PREFIJO = 'GRO-';
export const TRABAJADORES = 2;
export const GRUPOS = { gro: { prefijo: PREFIJO, nombre: 'todo el estado' } };
export const es = (codigo) => String(codigo || '').startsWith(PREFIJO);
export { limiteGuardado };
export const META = { km: 535, inicial: 'GRO-2_17_6', abierto: 'Guerrero · Civiles', edictos: 'Periódico Oficial del Gobierno del Estado de Guerrero',
  fuente: `Fuente oficial: <a href="${PAGINA}" target="_blank" rel="noopener">Tribunal Superior de Justicia del Estado de Guerrero (listas de acuerdos)</a>: 71 juzgados de primera instancia. El sitio omite los nombres de las partes y dice que su información no es oficial: busca por número de expediente. Historia desde 2019.` };

const MATERIA = { 1: 'Guerrero · Penales', 2: 'Guerrero · Civiles', 3: 'Guerrero · Familiares', 123: 'Guerrero · Mixtos', 8: 'Guerrero · Laborales' };
const ORDEN = ['Guerrero · Civiles', 'Guerrero · Familiares', 'Guerrero · Mixtos', 'Guerrero · Penales', 'Guerrero · Laborales'];
const ACENTOS = [[/Unico/g, 'Único'], [/Decimo/g, 'Décimo'], [/Alarcon/g, 'Alarcón'], [/Alvarez/g, 'Álvarez'], [/Cuauhtemoc/g, 'Cuauhtémoc'], [/Montaña/g, 'Montaña'], [/ de Primera Instancia/g, '']];
let CATALOGO = null, POR_CODIGO = new Map();
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  const lista = await leerCatalogo('guerrero_juzgados.json');
  POR_CODIGO = new Map(lista.map((j) => [PREFIJO + j.codigo, j]));
  CATALOGO = lista.map((j) => ({ materia_id: 1400, materia: MATERIA[j.ramo] || 'Guerrero · Otros', juzgado: bonito(j.juzgado.replace(/^[-\s]+/, ''), ACENTOS), codigo: PREFIJO + j.codigo, estado: ESTADO }))
    .sort((a, b) => ORDEN.indexOf(a.materia) - ORDEN.indexOf(b.materia) || a.juzgado.localeCompare(b.juzgado, 'es'));
  return CATALOGO;
}
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;

const conTurno = crearFila(2, 400);
const ent = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&([AEIOUN])(acute|tilde);/gi, (x, l, t) => ({ a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', n: 'ñ' })[l.toLowerCase()][l === l.toUpperCase() ? 'toUpperCase' : 'toLowerCase']());
async function consulta(j, sec, mat, fecha) {
  const body = new URLSearchParams({ IdRamo: String(j.ramo), select1: String(j.distrito), ramoSeleccionado: String(j.ramo), select2: String(j.juzgado_id),
    select3: String(sec), fechaId: fecha, select4: mat ? String(mat) : '', btn1: 'Ver publicados' });
  let error = '';
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const r = await conTurno(() => fetch(BASE, { method: 'POST', body, signal: AbortSignal.timeout(60000), headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' } }));
      if (r.ok) {
        const html = await r.text();
        if (!/miFormulario|divResultados/.test(html)) throw new Error('respuesta inesperada del sitio de Guerrero');
        return [...html.matchAll(/<tr class='iceDatTblRow\d'>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => limpio(ent(c[1].replace(/<[^>]+>/g, ' ')))));
      }
      error = `HTTP ${r.status}`;
    } catch (e) { error = e.name === 'TimeoutError' ? 'el sitio de Guerrero tardó demasiado' : e.message; }
    await new Promise((s) => setTimeout(s, 3000 * intento));
  }
  throw new Error(error);
}

export async function obtenerLista(codigo, fecha) {
  await catalogo();
  const j = POR_CODIGO.get(codigo);
  const base = { codigo, fecha, url: PAGINA, noGuardar: fecha >= hoyMexico() };
  if (!j) return { ...base, estado: 'error', detalle: 'juzgado de Guerrero desconocido' };
  if (fecha < '2019-01-01') return { ...base, estado: 'sin_lista', detalle: 'El sitio de Guerrero tiene listas desde 2019' };
  try {
    const acuerdos = [], vistos = new Set();
    for (const sec of (j.secretarias.length ? j.secretarias : ['0'])) {
      for (const mat of (j.materias.length ? j.materias : [null])) {
        for (const c of await consulta(j, sec, mat, fecha)) {
          if (c.length < 2 || !/\d/.test(c[0])) continue;
          const k = c.join('|');
          if (vistos.has(k)) continue;
          vistos.add(k);
          const m = c[1].match(/^(.*?)\s*\((.*)\)\s*$/);
          acuerdos.push(acuerdo({ expediente: c[0], juicio: m ? m[1] : c[1], sintesis: m ? m[2] : '', extra: c[2] ? [`Secretaría: ${c[2]}`] : [] }));
        }
      }
    }
    if (!acuerdos.length) return { ...base, estado: 'sin_lista', detalle: 'Sin acuerdos publicados ese día' };
    return { ...base, estado: 'ok', paginas: null, acuerdos, descargado: new Date().toISOString() };
  } catch (e) {
    return { ...base, estado: 'error', detalle: e.message };
  }
}
