// Fuente: Poder Judicial del Estado de Puebla - Lista de notificaciones en juzgados
// https://secgj.pjpuebla.gob.mx/listas/consulta/
// Los PDF tienen nombres con un código al azar, así que se usa el formulario de la página (POST sala=<nombre del
// juzgado>, mes, anio; sin captcha, desde 2018): devuelve los PDF de ese juzgado y mes, con la fecha en el nombre
// del archivo (nuevo_lista_notificacion_AAAA-MM-DD_xxxx.pdf). Se pide el MES una vez (guardado en memoria) y se
// bajan los PDF del día. Catálogo (66 órganos) del select "sala": fuentes/puebla_juzgados.json. Prefijo PUE-.
// OJO: es la lista de NOTIFICACIONES y las partes vienen tapadas ("***** VS *****"): solo sirve para buscar por
// número de expediente. Cada PDF pesa más de 1 MB, por eso la descarga histórica empieza en 2026.
import { UA, limpio, crearFila, leerCatalogo, bonito, acuerdo, limiteGuardado, hoyMexico } from './fuente-base.js';
import { pdfATexto } from './slp.js';

const BASE = 'https://secgj.pjpuebla.gob.mx/listas/consulta/';
export const PAGINA = BASE;
export const ESTADO = 'Puebla';
export const DESCRIPCION = 'Lista de notificaciones de los juzgados del Poder Judicial del Estado de Puebla';
export const PREFIJO = 'PUE-';
export const TRABAJADORES = 2;
export const GRUPOS = { pue: { prefijo: PREFIJO, nombre: 'todo el estado' } };
export const es = (codigo) => String(codigo || '').startsWith(PREFIJO);
export { limiteGuardado };
export const META = { km: 451, inicial: 'PUE-01', abierto: 'Puebla · Capital · Civiles, mercantiles y financieros', edictos: 'Periódico Oficial del Estado de Puebla',
  fuente: `Fuente oficial: <a href="${PAGINA}" target="_blank" rel="noopener">Poder Judicial del Estado de Puebla (lista de notificaciones)</a>: 66 juzgados, salas y tribunales laborales. El sitio tapa los nombres de las partes: busca por número de expediente. El archivo de esta computadora tiene Puebla desde enero de 2026.` };

function materiaDe(n) {
  if (/SALA/.test(n)) return 'Puebla · Salas';
  if (/LABORAL/.test(n)) return 'Puebla · Laborales';
  if (/FAMILIAR CAPITAL|MECANISMOS/.test(n)) return 'Puebla · Capital · Familiares';
  if (/ESPECIALIZADO EN (MATERIA CIVIL|MATERIA MERCANTIL|ASUNTOS)|EXHORTOS/.test(n)) return 'Puebla · Capital · Civiles, mercantiles y financieros';
  return 'Puebla · Resto del estado';
}
const ORDEN = ['Puebla · Capital · Civiles, mercantiles y financieros', 'Puebla · Capital · Familiares', 'Puebla · Resto del estado', 'Puebla · Salas', 'Puebla · Laborales'];
const ACENTOS = [[/Septimo/g, 'Séptimo'], [/Decimo/g, 'Décimo'], [/Tehuacan/g, 'Tehuacán'], [/Serdan/g, 'Serdán'], [/Juarez/g, 'Juárez'], [/Civil\/penal/g, 'Civil y Penal'],
  [/Sede,en|Sede, en/g, 'sede en'], [/ Huauchinango| Tetela| Teziutlán| Zacatlán| Izúcar/g, (x) => ' de' + x]];
let CATALOGO = null, POR_CODIGO = new Map();
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  const lista = await leerCatalogo('puebla_juzgados.json');
  POR_CODIGO = new Map(lista.map((j) => [PREFIJO + j.codigo, j]));
  CATALOGO = lista.map((j) => ({ materia_id: 1200, materia: materiaDe(j.juzgado), juzgado: bonito(j.juzgado, ACENTOS), codigo: PREFIJO + j.codigo, estado: ESTADO }))
    .sort((a, b) => ORDEN.indexOf(a.materia) - ORDEN.indexOf(b.materia));
  return CATALOGO;
}
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;

const conTurno = crearFila(1, 800);
async function pedir(url, opciones = {}) {
  let error = '';
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const r = await conTurno(() => fetch(url, { ...opciones, headers: { 'User-Agent': UA, ...(opciones.headers || {}) }, signal: AbortSignal.timeout(120000) }));
      if (r.ok) return r;
      error = `HTTP ${r.status}`;
    } catch (e) { error = e.name === 'TimeoutError' ? 'el sitio de Puebla tardó demasiado' : e.message; }
    await new Promise((s) => setTimeout(s, 4000 * intento));
  }
  throw new Error(error);
}
// Mes de un juzgado -> Map(fecha -> [urls de PDF])
const MESES = new Map();
function mes(valor, aaaamm) {
  const k = `${valor}|${aaaamm}`;
  if (MESES.has(k)) return MESES.get(k);
  const [a, m] = aaaamm.split('-');
  const p = pedir(BASE, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ sala: valor, mes: String(+m), anio: a, id_titulo: '' }) })
    .then((r) => r.text()).then((html) => {
      const porDia = new Map();
      for (const x of html.matchAll(/href="(pdfview_lista\.php\?archivo=[^"]*?_(\d{4}-\d{2}-\d{2})_[^"]*\.pdf)"/gi)) {
        if (!porDia.has(x[2])) porDia.set(x[2], new Set());
        porDia.get(x[2]).add(new URL(x[1], BASE).href);
      }
      return porDia;
    });
  MESES.set(k, p);
  p.catch(() => MESES.delete(k));
  setTimeout(() => MESES.delete(k), 20 * 60000).unref?.();
  return p;
}
// "1 EXP. 0583/2026 / REIVINDICATORIA / ***** VS ***** / Auto de fecha 2026-11-20 / Texto"
export function separar(texto) {
  const t = texto.replace(/PODER JUDICIAL DEL ESTADO DE PUEBLA[\s\S]*?ASUNTO NOTIFICACION\n?/g, '\n');
  const idx = [...t.matchAll(/(?:^|\n)\s*\d{1,4}\s+(?:EXP\.|TOCA|EXHORTO|CUADERNO)[^\n]*?(\d{1,6}\/\d{4}\S*)/g)];
  return idx.map((m, i) => {
    const bloque = t.slice(m.index + m[0].length, i + 1 < idx.length ? idx[i + 1].index : t.length);
    const [antes, despues = ''] = bloque.split(/\*+\s*VS\s*\*+/);
    const fechaAuto = (despues.match(/Auto de fecha\s*(\S+)/) || [])[1];
    return acuerdo({ expediente: m[1], juicio: limpio(antes), sintesis: limpio(despues.replace(/Auto de fecha\s*\S+/, '')), extra: fechaAuto ? [`Auto de fecha: ${fechaAuto}`] : [] });
  });
}

export async function obtenerLista(codigo, fecha) {
  await catalogo();
  const j = POR_CODIGO.get(codigo);
  const base = { codigo, fecha, url: PAGINA, noGuardar: fecha >= hoyMexico() };
  if (!j) return { ...base, estado: 'error', detalle: 'juzgado de Puebla desconocido' };
  if (fecha < '2018-01-01') return { ...base, estado: 'sin_lista', detalle: 'El sitio de Puebla tiene listas desde 2018' };
  try {
    const urls = [...((await mes(j.valor, fecha.slice(0, 7))).get(fecha) || [])];
    if (!urls.length) return { ...base, estado: 'sin_lista', detalle: 'Sin lista de notificaciones ese día' };
    const acuerdos = [];
    let paginas = 0;
    for (const u of urls) {
      const buf = Buffer.from(await (await pedir(u)).arrayBuffer());
      if (!buf.subarray(0, 4).toString().startsWith('%PDF')) continue;
      const { texto, paginas: p } = await pdfATexto(buf);
      paginas += p;
      acuerdos.push(...separar(texto));
    }
    if (!acuerdos.length) return { ...base, url: urls[0], estado: 'danado', paginas, detalle: 'PDF sin renglones legibles' };
    return { ...base, url: urls[0], estado: 'ok', paginas, acuerdos, descargado: new Date().toISOString() };
  } catch (e) {
    return { ...base, estado: 'error', detalle: e.message };
  }
}
