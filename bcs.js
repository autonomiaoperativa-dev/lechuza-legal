// Fuente: Poder Judicial del Estado de Baja California Sur - Tribunal Electrónico, Lista de Acuerdos (acceso libre)
// https://e-tribunalbcs.mx/AccesoLibre/LiAcuerdosBusqueda.aspx (ASP.NET WebForms + calendario DevExpress, sin captcha).
// Cada consulta es un "postback": se mandan los campos ocultos de la última respuesta (__VIEWSTATE...), el municipio
// (gMunicipios), el juzgado (ddlJuzgado) y el calendario como JSON {"selectedDates":["MM/DD/AAAA"]} con
// __EVENTTARGET=ctl00$ContentPlaceHolder1$ASPxCalendar1. Cambiar de municipio o de juzgado pide antes su propio postback.
// Por eso hay una "sesión" por municipio y sus consultas van de una en una. Tabla tblResultados: número (Expediente:,
// Exhorto:, Amparo:...), partes ("JUICIO.- ACTOR VS DEMANDADO (ACUERDO)") y síntesis. Historia desde marzo de 2014.
// Catálogo (71 órganos de 5 municipios; sin áreas administrativas): fuentes/bcs_juzgados.json. Prefijo BCS-.
import { UA, limpio, crearFila, leerCatalogo, acuerdo, limiteGuardado, hoyMexico } from './fuente-base.js';

const URL_LISTA = 'https://e-tribunalbcs.mx/AccesoLibre/LiAcuerdosBusqueda.aspx';
export const PAGINA = URL_LISTA;
export const ESTADO = 'Baja California Sur';
export const DESCRIPCION = 'Lista de acuerdos del Tribunal Electrónico del Poder Judicial del Estado de Baja California Sur';
export const PREFIJO = 'BCS-';
export const TRABAJADORES = 2;
export const GRUPOS = { bcs: { prefijo: PREFIJO, nombre: 'todo el estado' } };
export const es = (codigo) => String(codigo || '').startsWith(PREFIJO);
export { limiteGuardado };
export const META = { km: 979, inicial: 'BCS-LAPAZ_10', abierto: 'Baja California Sur · La Paz', edictos: 'Boletín Oficial del Gobierno del Estado de Baja California Sur',
  fuente: `Fuente oficial: <a href="${PAGINA}" target="_blank" rel="noopener">Tribunal Electrónico del Poder Judicial de Baja California Sur (lista de acuerdos)</a>: 71 juzgados, tribunales y salas de La Paz, Los Cabos, Comondú, Loreto y Mulegé. Historia desde 2014.` };

const ORDEN = ['La Paz', 'Los Cabos', 'Comondú', 'Loreto', 'Mulegé'];
let CATALOGO = null, POR_CODIGO = new Map();
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  const lista = await leerCatalogo('bcs_juzgados.json');
  POR_CODIGO = new Map(lista.map((j) => [PREFIJO + j.codigo, j]));
  CATALOGO = lista.map((j) => {
    let juzgado = j.juzgado.replace(/ de Primera Instancia/g, '').replace(/, Baja California Sur$/, '');
    if (j.municipio !== 'rbLaPaz' && !juzgado.includes(j.municipio_nombre) && !/San José|Cabo San Lucas|Santa Rosalía|Loreto|Comondú|Mulegé/.test(juzgado)) juzgado += ` (${j.municipio_nombre})`;
    return { materia_id: 1500, materia: `Baja California Sur · ${j.municipio_nombre}`, juzgado, codigo: PREFIJO + j.codigo, estado: ESTADO };
  }).sort((a, b) => ORDEN.indexOf(a.materia.split(' · ')[1]) - ORDEN.indexOf(b.materia.split(' · ')[1]));
  return CATALOGO;
}
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;

const dec = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const ocultos = (h) => {
  const o = Object.fromEntries([...h.matchAll(/<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"/g)].map((m) => [m[1], dec(m[2])]));
  delete o.DXScript; delete o.DXCss;
  return o;
};
const pausa = crearFila(3, 500);
// Una sesión por municipio: {html, cookies, juzgado, fila}
const SESIONES = new Map();
async function pedir(s, campos) {
  const r = await pausa(() => fetch(URL_LISTA, { method: campos ? 'POST' : 'GET', signal: AbortSignal.timeout(90000),
    headers: { 'User-Agent': UA, Cookie: s.cookies || '', ...(campos ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    body: campos ? new URLSearchParams(campos) : undefined }));
  const sc = r.headers.getSetCookie();
  if (sc.length) s.cookies = sc.map((c) => c.split(';')[0]).join('; ');
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const html = await r.text();
  if (!/__VIEWSTATE/.test(html)) throw new Error('respuesta inesperada del Tribunal Electrónico de BCS');
  s.html = html;
  return html;
}
const campo = (n) => `ctl00$ContentPlaceHolder1$${n}`;
async function abrir(s, municipio) {
  s.cookies = ''; s.juzgado = null;
  await pedir(s);
  if (municipio !== 'rbLaPaz') await pedir(s, { ...ocultos(s.html), [campo('gMunicipios')]: municipio, __EVENTTARGET: campo(municipio), __EVENTARGUMENT: '' });
}
function enFila(municipio, trabajo) {
  if (!SESIONES.has(municipio)) SESIONES.set(municipio, { fila: Promise.resolve(), html: null });
  const s = SESIONES.get(municipio);
  const p = s.fila.then(() => trabajo(s));
  s.fila = p.catch(() => {});
  return p;
}
function filas(html) {
  const i = html.indexOf('id="ctl00_ContentPlaceHolder1_tblResultados"');
  if (i < 0) return [];
  const tabla = html.slice(i, html.indexOf('</table>', i));
  return [...tabla.matchAll(/<tr>\s*<td>([\s\S]*?)<\/tr>/g)].map((m) => [...('<td>' + m[1]).matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)]
    .map((c) => limpio(dec(c[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t]+/g, ' '))));
}

export async function obtenerLista(codigo, fecha) {
  await catalogo();
  const j = POR_CODIGO.get(codigo);
  const base = { codigo, fecha, url: PAGINA, noGuardar: fecha >= hoyMexico() };
  if (!j) return { ...base, estado: 'error', detalle: 'juzgado de Baja California Sur desconocido' };
  if (fecha < '2014-03-07') return { ...base, estado: 'sin_lista', detalle: 'El Tribunal Electrónico de BCS tiene listas desde marzo de 2014' };
  const [a, m, d] = fecha.split('-');
  const md = `${m}/${d}/${a}`;
  let error = '';
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const html = await enFila(j.municipio, async (s) => {
        if (!s.html || intento > 1) await abrir(s, j.municipio);
        const comunes = { [campo('gMunicipios')]: j.municipio, [campo('ddlJuzgado')]: j.valor, [campo('ddlTipoDocumento')]: '4', [campo('txtNumero')]: '', [campo('txtAnio')]: '', __EVENTARGUMENT: '', __LASTFOCUS: '' };
        if (s.juzgado !== j.valor) {
          await pedir(s, { ...ocultos(s.html), ...comunes, __EVENTTARGET: campo('ddlJuzgado') });
          s.juzgado = j.valor;
        }
        return pedir(s, { ...ocultos(s.html), ...comunes, [campo('ASPxCalendar1')]: JSON.stringify({ visibleDate: md, initialVisibleDate: md, selectedDates: [md] }), __EVENTTARGET: campo('ASPxCalendar1') });
      });
      const quien = (html.match(/<option selected="selected" value="(\d+)"/) || [])[1];
      if (quien && quien !== j.valor) throw new Error('el sitio respondió otro juzgado');
      const dia = /Resultados encontrados con Fecha de/.test(html);
      const acuerdos = filas(html).filter((c) => c.length >= 4).map((c) => {
        const num = c[1].match(/^([^:]+):\s*(.+)$/);
        const partes = c[2].replace(/\(ACUERDO\)\s*$/i, '').trim();
        const pj = partes.match(/^(.*?)\.-\s*(.*)$/s);
        return acuerdo({ expediente: num ? num[2] : c[1], juicio: pj ? pj[1] : '', partes: pj ? pj[2] : partes, sintesis: c[3],
          extra: num && !/^Expediente$/i.test(num[1]) ? [`Tipo: ${num[1]}`] : [] });
      });
      if (!acuerdos.length) return { ...base, estado: 'sin_lista', detalle: dia ? 'Lista sin acuerdos' : 'Sin lista publicada ese día' };
      return { ...base, estado: 'ok', paginas: null, acuerdos, descargado: new Date().toISOString() };
    } catch (e) {
      error = e.name === 'TimeoutError' ? 'el Tribunal Electrónico de BCS tardó demasiado' : e.message;
      await new Promise((x) => setTimeout(x, 3000 * intento));
    }
  }
  return { ...base, estado: 'error', detalle: error };
}
