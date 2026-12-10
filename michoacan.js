// Fuente: Poder Judicial del Estado de Michoacán - Listas de acuerdos de juzgados
// https://www.poderjudicialmichoacan.gob.mx/web/tramites/listaAcuerdos.aspx?op=juzgados&distrito=<distrito>
// Cada página de distrito (23) muestra, por juzgado (<h3 class="accordion-heading">), los ÚLTIMOS 5 DÍAS con lista,
// como enlaces cifrados verList.aspx?p=... con title "Lista de Acuerdos del día miércoles, 09 de diciembre de 2026".
// La página de la lista trae renglones "1. 292/2026 Juicio: asunto" + texto del acuerdo; las personas salen con
// iniciales. NO hay forma pública de pedir fechas viejas por juzgado (el histórico es solo por expediente, y
// verLista.aspx?acronimo=..&fecha=AAMMDD ya no responde), así que Michoacán se guarda solo desde que se empezó a
// descargar a diario. robots.txt no prohíbe /web/tramites/. Catálogo (215 juzgados): fuentes/michoacan_juzgados.json;
// código MICH-<distrito>_<6 letras del nombre>. Prefijo MICH-.
import crypto from 'node:crypto';
import { UA, limpio, crearFila, leerCatalogo, bonito, acuerdo, limiteGuardado, hoyMexico } from './fuente-base.js';

const BASE = 'https://www.poderjudicialmichoacan.gob.mx/web/tramites/';
export const PAGINA = BASE + 'listaAcuerdos.aspx?op=juzgados&distrito=morelia';
export const ESTADO = 'Michoacán';
export const DESCRIPCION = 'Listas de acuerdos de los juzgados del Poder Judicial del Estado de Michoacán';
export const PREFIJO = 'MICH-';
export const TRABAJADORES = 2;
export const GRUPOS = { mich: { prefijo: PREFIJO, nombre: 'todo el estado' } };
export const es = (codigo) => String(codigo || '').startsWith(PREFIJO);
export { limiteGuardado };
export const META = { km: 330, inicial: 'MICH-MOREL_126722', abierto: 'Michoacán · Morelia', edictos: 'Periódico Oficial del Gobierno del Estado de Michoacán',
  fuente: `Fuente oficial: <a href="${PAGINA}" target="_blank" rel="noopener">Poder Judicial del Estado de Michoacán (listas de acuerdos)</a>: 215 juzgados en 23 distritos. El sitio solo muestra los últimos 5 días de cada juzgado, así que el archivo de Michoacán empieza en diciembre de 2026. Las personas aparecen con iniciales.` };

const clave = (s) => limpio(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const MESES = { enero: '01', febrero: '02', marzo: '03', abril: '04', mayo: '05', junio: '06', julio: '07', agosto: '08', septiembre: '09', octubre: '10', noviembre: '11', diciembre: '12' };
let CATALOGO = null, POR_CODIGO = new Map();
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  const lista = await leerCatalogo('michoacan_juzgados.json');
  POR_CODIGO = new Map(lista.map((j) => [PREFIJO + j.codigo, j]));
  CATALOGO = lista.map((j) => ({ materia_id: 1700, materia: j.distrito === 'morelia' ? 'Michoacán · Morelia' : 'Michoacán · Resto del estado',
    juzgado: `${bonito(j.juzgado, [[/ - /g, ', '], [/Linea/g, 'Línea']])}${j.distrito === 'morelia' ? '' : ` (${j.distrito_nombre})`}`, codigo: PREFIJO + j.codigo, estado: ESTADO }))
    .sort((a, b) => (a.materia === 'Michoacán · Morelia' ? 0 : 1) - (b.materia === 'Michoacán · Morelia' ? 0 : 1) || a.juzgado.localeCompare(b.juzgado, 'es'));
  return CATALOGO;
}
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;
export const codigoDe = (distrito, nombreJuzgado) => `${clave(distrito).replace(/ /g, '').slice(0, 5)}_${crypto.createHash('sha1').update(clave(nombreJuzgado)).digest('hex').slice(0, 6).toUpperCase()}`;

const conTurno = crearFila(1, 800);
async function texto(url) {
  let error = '';
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const r = await conTurno(() => fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(90000) }));
      if (r.ok) return await r.text();
      error = `HTTP ${r.status}`;
    } catch (e) { error = e.name === 'TimeoutError' ? 'el sitio de Michoacán tardó demasiado' : e.message; }
    await new Promise((s) => setTimeout(s, 3000 * intento));
  }
  throw new Error(error);
}
// Página de un distrito -> Map(clave del juzgado -> Map(fecha -> url))
const DISTRITOS = new Map();
function distrito(slug) {
  if (DISTRITOS.has(slug)) return DISTRITOS.get(slug);
  const p = texto(`${BASE}listaAcuerdos.aspx?op=juzgados&distrito=${encodeURIComponent(slug)}`).then((html) => {
    const mapa = new Map();
    for (const parte of html.split('<h3 class="accordion-heading">').slice(1)) {
      const n = clave(parte.slice(0, parte.indexOf('</h3>')).replace(/<[^>]+>/g, ' '));
      const dias = new Map();
      for (const m of parte.matchAll(/href='(verList\.aspx\?p=[^']+)'[^>]*title='[^']*?(\d{1,2}) de (\w+) de (\d{4})'/g)) {
        const mes = MESES[m[3].toLowerCase()];
        if (mes) dias.set(`${m[4]}-${mes}-${m[2].padStart(2, '0')}`, BASE + m[1]);
      }
      mapa.set(n, dias);
    }
    if (!mapa.size) throw new Error('la página del distrito de Michoacán no trae juzgados');
    return mapa;
  });
  DISTRITOS.set(slug, p);
  p.catch(() => DISTRITOS.delete(slug));
  setTimeout(() => DISTRITOS.delete(slug), 30 * 60000).unref?.();
  return p;
}
const ENT = { nbsp: ' ', amp: '&', quot: '"', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ' };
const ent = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&([a-zA-Z]+);/g, (x, n) => ENT[n] ?? x);
export function separar(html) {
  return [...html.matchAll(/lblNumeroFila_\d+">[^<]*<\/span>\s*<span>([\s\S]*?)<\/span>\s*<\/h6>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/g)].map((m) => {
    const cab = limpio(ent(m[1].replace(/<[^>]+>/g, ' ')));
    const e = cab.match(/^(\S+)\s+(.*)$/) || [null, cab, ''];
    const [juicio, ...asunto] = e[2].split(':');
    return acuerdo({ expediente: e[1], juicio, sintesis: limpio(ent(m[2].replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' '))), extra: asunto.length ? [`Asunto: ${limpio(asunto.join(':'))}`] : [] });
  });
}

export async function obtenerLista(codigo, fecha) {
  await catalogo();
  const j = POR_CODIGO.get(codigo);
  const base = { codigo, fecha, url: PAGINA, noGuardar: fecha >= hoyMexico() };
  if (!j) return { ...base, estado: 'error', detalle: 'juzgado de Michoacán desconocido' };
  try {
    const dias = (await distrito(j.distrito)).get(clave(j.juzgado));
    if (!dias) return { ...base, estado: 'error', detalle: 'El juzgado ya no aparece en la página de su distrito' };
    const url = dias.get(fecha);
    if (!url) {
      const masVieja = [...dias.keys()].sort()[0];
      if (!masVieja || fecha < masVieja) return { ...base, estado: 'error', noGuardar: true, detalle: 'Michoacán solo publica los últimos 5 días con lista de cada juzgado' };
      return { ...base, estado: 'sin_lista', detalle: 'Sin lista publicada ese día' };
    }
    const html = await texto(url);
    const acuerdos = separar(html);
    if (!acuerdos.length) return { ...base, url, estado: /lblNumeroFila/.test(html) ? 'danado' : 'sin_lista', detalle: 'Lista sin renglones legibles' };
    return { ...base, url, estado: 'ok', paginas: null, acuerdos, descargado: new Date().toISOString() };
  } catch (e) {
    return { ...base, estado: 'error', detalle: e.message };
  }
}
