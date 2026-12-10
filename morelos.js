// Fuente: Tribunal Superior de Justicia del Estado de Morelos - Boletín Judicial digital (desde el 21/01/2019)
// https://boletinjudicial.tsjmorelos.gob.mx/boletinjudicial.php
// Búsqueda (GET, sin captcha): ?buscar=1&inicio=AAAA-MM-DD&fin=AAAA-MM-DD&texto=&area=<distrito>&juzgado=0&secretaria=0
// Devuelve hasta 50 publicaciones (<article>) y un enlace "Mostrar más resultados" (publicacion=...&registro=...).
// Cada publicación: encabezado "Boletín N — fecha<br>JUZGADO · SECRETARÍA · Acuerdo" y el texto con renglones
// "1.- 79/2026-1-OP.- Partes.- Juicio.- ...". Los nombres de juzgado se repiten entre distritos, así que se pide el
// DISTRITO completo de un día (una vez, guardado en memoria) y se reparte por nombre dentro del distrito.
// Catálogo (81 órganos) de ?accion=catalogo&tipo=juzgado&padre=<distrito>: fuentes/morelos_juzgados.json. Prefijo MOR-.
import { UA, limpio, crearFila, leerCatalogo, bonito, acuerdo, limiteGuardado, hoyMexico } from './fuente-base.js';

const API = 'https://boletinjudicial.tsjmorelos.gob.mx/boletinjudicial.php';
export const PAGINA = API;
export const ESTADO = 'Morelos';
export const DESCRIPCION = 'Boletín Judicial del Tribunal Superior de Justicia del Estado de Morelos';
export const PREFIJO = 'MOR-';
export const TRABAJADORES = 2;
export const GRUPOS = { mor: { prefijo: PREFIJO, nombre: 'todo el estado' } };
export const es = (codigo) => String(codigo || '').startsWith(PREFIJO);
export { limiteGuardado };
export const META = { km: 404, inicial: 'MOR-1', abierto: 'Morelos · Cuernavaca', edictos: 'Periódico Oficial "Tierra y Libertad"',
  fuente: `Fuente oficial: <a href="${PAGINA}" target="_blank" rel="noopener">Boletín Judicial del Tribunal Superior de Justicia del Estado de Morelos</a>: 81 juzgados, salas, juzgados de paz y tribunales laborales. El boletín digital empieza el 21 de enero de 2019.` };

const clave = (s) => limpio(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
function materiaDe(j) {
  if (j.area === 10 || j.area === 13) return 'Morelos · Salas';
  if (j.area === 19) return 'Morelos · Laborales';
  if (j.area === 11) return 'Morelos · Juzgados de paz';
  if (j.area === 1) return 'Morelos · Cuernavaca';
  return 'Morelos · Resto del estado';
}
const ORDEN = ['Morelos · Cuernavaca', 'Morelos · Resto del estado', 'Morelos · Salas', 'Morelos · Laborales', 'Morelos · Juzgados de paz'];
let CATALOGO = null, POR_CODIGO = new Map();
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  const lista = await leerCatalogo('morelos_juzgados.json');
  POR_CODIGO = new Map(lista.map((j) => [PREFIJO + j.codigo, j]));
  CATALOGO = lista.map((j) => {
    let juzgado = bonito(j.juzgado, [[/ de Primera Instancia/g, '']]);
    if (j.area === 11) juzgado = `Juzgado de Paz de ${juzgado}`;
    else if (j.area >= 2 && j.area <= 9) juzgado += ` (${j.area_nombre})`;
    return { materia_id: 1000, materia: materiaDe(j), juzgado, codigo: PREFIJO + j.codigo, estado: ESTADO };
  }).sort((a, b) => ORDEN.indexOf(a.materia) - ORDEN.indexOf(b.materia) || a.juzgado.localeCompare(b.juzgado, 'es'));
  return CATALOGO;
}
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;

const conTurno = crearFila(1, 700);
const ENT = { amp: '&', nbsp: ' ', quot: '"', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', Ntilde: 'Ñ' };
const ent = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&([a-zA-Z]+);/g, (x, n) => ENT[n] ?? x);
async function pagina(url) {
  let error = '';
  for (let intento = 1; intento <= 4; intento++) {
    try {
      const r = await conTurno(() => fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(90000) }));
      if (r.status === 429) { error = 'el boletín de Morelos pidió esperar (429)'; await new Promise((s) => setTimeout(s, 60000 * intento)); continue; }
      if (r.ok) return await r.text();
      error = `HTTP ${r.status}`;
    } catch (e) { error = e.name === 'TimeoutError' ? 'el boletín de Morelos tardó demasiado' : e.message; }
    await new Promise((s) => setTimeout(s, 3000 * intento));
  }
  throw new Error(error);
}
// Renglones del texto de una publicación
function renglones(cuerpo) {
  const t = ent(cuerpo.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/[ \t]+/g, ' ');
  const out = [];
  // "1.- 79/2026-1-OP.- Partes.- Juicio..." o, en familiares, "429/2025 folio 2998 Partes. Juicio. Auto"
  for (const m of t.matchAll(/(?:^|\n)\s*(?:\d{1,4}\s*\.?\s*-\s*)?(\d{1,6}\/\d{2,4}(?![\d/])(?:-[\w°ª]+)*)\s*\.?\s*-?\s*([^\n]*)/g)) {
    let partes = m[2].split(/\.\s*-|\.-/).map((x) => limpio(x)).filter(Boolean);
    if (partes.length < 2) partes = m[2].replace(/^\s*folio\s+\d+\s*/i, '').split(/\.\s+/).map((x) => limpio(x)).filter(Boolean);
    out.push(acuerdo({ expediente: m[1].replace(/^(\d+)\/(\d{2})(?!\d)/, (_, n, a) => `${n}/20${a}`), partes: partes[0] || '', juicio: partes[1] || '',
      sintesis: partes.slice(2).join('. ') }));
  }
  return out;
}
// Distrito completo de un día -> Map(nombre normalizado del juzgado -> [acuerdos])
const DIAS = new Map();
function distritoDia(area, fecha) {
  const k = `${area}|${fecha}`;
  if (DIAS.has(k)) return DIAS.get(k);
  const p = (async () => {
    const porNombre = new Map();
    let url = `${API}?buscar=1&inicio=${fecha}&fin=${fecha}&texto=&area=${area}&juzgado=0&secretaria=0`;
    for (let vuelta = 0; url && vuelta < 60; vuelta++) {
      const html = await pagina(url);
      if (!/id="resultados"/.test(html)) throw new Error('respuesta inesperada del boletín de Morelos');
      for (const a of html.matchAll(/<article[\s\S]*?<div class="panel-heading">([\s\S]*?)<\/div>\s*<div class="panel-body[^"]*">([\s\S]*?)<\/div>\s*<\/article>/g)) {
        const cab = ent(a[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).split('\n');
        if (!cab[0].includes(fecha)) continue;
        const juz = clave((cab[1] || '').split('·')[0]);
        if (!porNombre.has(juz)) porNombre.set(juz, []);
        porNombre.get(juz).push(...renglones(a[2]));
      }
      const sig = html.match(/id="continuar-busqueda" href="([^"]+)"/);
      url = sig ? new URL(sig[1].replace(/&amp;/g, '&').replace(/#.*$/, ''), API).href : null;
    }
    return porNombre;
  })();
  DIAS.set(k, p);
  p.catch(() => DIAS.delete(k));
  setTimeout(() => DIAS.delete(k), 15 * 60000).unref?.();
  return p;
}

export async function obtenerLista(codigo, fecha) {
  await catalogo();
  const base = { codigo, fecha, url: `${API}?buscar=1&inicio=${fecha}&fin=${fecha}&texto=&area=0&juzgado=0&secretaria=0`, noGuardar: fecha >= hoyMexico() };
  const j = POR_CODIGO.get(codigo);
  if (!j) return { ...base, estado: 'error', detalle: 'juzgado de Morelos desconocido' };
  if (fecha < '2019-01-21') return { ...base, estado: 'sin_lista', detalle: 'El boletín digital de Morelos empieza el 21/01/2019' };
  try {
    const d = await distritoDia(j.area, fecha);
    const lista = d.get(clave(j.juzgado)) || [];
    if (!lista.length) return { ...base, estado: 'sin_lista', detalle: 'Ese juzgado no publicó acuerdos ese día' };
    return { ...base, estado: 'ok', paginas: null, acuerdos: lista, descargado: new Date().toISOString() };
  } catch (e) {
    return { ...base, estado: 'error', detalle: e.message };
  }
}
