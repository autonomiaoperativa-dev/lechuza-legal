// Fuente: Poder Judicial del Estado de Durango - Listas de acuerdos
// https://pjdgo.gob.mx/listas/
// Un PDF por juzgado y día: https://pjdgo.gob.mx/listas/documento.php?fecha=AAAA-MM-DD&codigo=<código>
// (404 = ese día no hay lista). Catálogo (41 órganos) de https://pjdgo.gob.mx/listas/assets/js/juzgados.js,
// guardado en fuentes/durango_juzgados.json. Prefijo DGO-.
// Cada renglón: número, expediente, tipo de juicio y "actor Vs demandado" (nombres completos), sin texto del acuerdo.
// OJO: el sitio solo guarda las listas de las últimas 4 a 6 semanas; lo anterior desaparece. Por eso la
// actualización diaria es la que construye el archivo de Durango.
import { UA, limpio, crearFila, leerCatalogo, acuerdo, limiteGuardado, hoyMexico } from './fuente-base.js';
import { pdfATexto } from './slp.js';

const API = 'https://pjdgo.gob.mx/listas/documento.php';
export const PAGINA = 'https://pjdgo.gob.mx/listas/';
export const ESTADO = 'Durango';
export const DESCRIPCION = 'Listas de acuerdos del Poder Judicial del Estado de Durango';
export const PREFIJO = 'DGO-';
export const GRUPOS = { dgo: { prefijo: PREFIJO, nombre: 'todo el estado' } };
export const es = (codigo) => String(codigo || '').startsWith(PREFIJO);
export { limiteGuardado };
export const META = { km: 429, inicial: 'DGO-CIV2', abierto: 'Durango · Capital · Civiles', edictos: 'Periódico Oficial del Gobierno del Estado de Durango',
  fuente: `Fuente oficial: <a href="${PAGINA}" target="_blank" rel="noopener">Poder Judicial del Estado de Durango</a>: 41 juzgados (Durango, Gómez Palacio, Lerdo y foráneos). El sitio solo guarda las listas de las últimas semanas; el archivo de esta computadora las conserva desde que se empezaron a descargar (octubre de 2026).` };

const SEDE = { durango: 'Capital', 'gomez-lerdo': 'Gómez Palacio y Lerdo', foraneos: 'Juzgados foráneos' };
function materiaDe(j) {
  if (j.sede === 'foraneos') return 'Durango · Juzgados foráneos';
  if (j.sede === 'gomez-lerdo') return 'Durango · Gómez Palacio y Lerdo';
  if (/Civil|Mercantil|Auxiliar/i.test(j.grupo)) return 'Durango · Capital · Civiles';
  if (/Famil|CJM/i.test(j.grupo)) return 'Durango · Capital · Familiares';
  return 'Durango · Capital · Laborales y secretarías';
}
const ORDEN = ['Durango · Capital · Civiles', 'Durango · Capital · Familiares', 'Durango · Capital · Laborales y secretarías', 'Durango · Gómez Palacio y Lerdo', 'Durango · Juzgados foráneos'];
let CATALOGO = null, ORIGINAL = new Map(); // DGO-CIV2 -> civ2 (el sitio distingue mayúsculas)
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  const lista = await leerCatalogo('durango_juzgados.json');
  ORIGINAL = new Map(lista.map((j) => [PREFIJO + j.codigo.toUpperCase(), j.codigo]));
  CATALOGO = lista.map((j) => ({ materia_id: 500, materia: materiaDe(j), juzgado: j.sede === 'durango' ? j.nombre : `${j.nombre} (${SEDE[j.sede] || j.sede})`,
    codigo: PREFIJO + j.codigo.toUpperCase(), estado: ESTADO })).sort((a, b) => ORDEN.indexOf(a.materia) - ORDEN.indexOf(b.materia));
  return CATALOGO;
}
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;

// Renglones: "12 00578/2016 ORDINARIO CIVIL\nACTOR Vs DEMANDADO". Cada uno empieza con número y expediente.
const RE_RENGLON = /(?:^|\n)\s*(\d{1,4})\s+(\d{1,6}\s*\/\s*\d{4}(?:-[A-Z0-9]+)?)\s/g;
export function separar(texto) {
  const idx = [...texto.matchAll(RE_RENGLON)];
  return idx.map((m, i) => {
    const fin = i + 1 < idx.length ? idx[i + 1].index : texto.length;
    const resto = limpio(texto.slice(m.index + m[0].length, fin));
    return acuerdo({ expediente: m[2].replace(/\s/g, ''), partes: resto, sintesis: '' });
  });
}

const conTurno = crearFila(2, 300);
export async function obtenerLista(codigo, fecha) {
  await catalogo();
  const clave = ORIGINAL.get(codigo);
  if (!clave) return { codigo, fecha, url: PAGINA, estado: 'error', detalle: 'juzgado de Durango desconocido' };
  const base = { codigo, fecha, url: `${API}?fecha=${fecha}&codigo=${encodeURIComponent(clave)}`, noGuardar: fecha >= hoyMexico() };
  let ultimoError = '';
  for (let intento = 1; intento <= 2; intento++) {
    try {
      const r = await conTurno(() => fetch(base.url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(90000) }));
      if (r.status === 404) return { ...base, estado: 'sin_lista', detalle: 'Sin lista publicada ese día (o ya no está en el sitio)' };
      if (!r.ok) { ultimoError = `HTTP ${r.status}`; continue; }
      if (!/pdf/i.test(r.headers.get('content-type') || '')) { ultimoError = 'el sitio no devolvió un PDF'; continue; }
      const { texto, paginas } = await pdfATexto(Buffer.from(await r.arrayBuffer()));
      const acuerdos = separar(texto);
      if (!acuerdos.length) return { ...base, estado: 'danado', paginas, detalle: 'PDF sin renglones legibles' };
      return { ...base, estado: 'ok', paginas, acuerdos, descargado: new Date().toISOString() };
    } catch (e) {
      ultimoError = e.name === 'TimeoutError' ? 'el sitio de Durango tardó demasiado' : e.message;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return { ...base, estado: 'error', detalle: ultimoError };
}
// Enlace directo al PDF de ese día (mientras el sitio lo conserve)
export const urlLista = (codigo, fecha) => (ORIGINAL.has(codigo) ? `${API}?fecha=${fecha}&codigo=${encodeURIComponent(ORIGINAL.get(codigo))}` : PAGINA);
