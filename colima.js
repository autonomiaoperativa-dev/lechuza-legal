// Fuente: Supremo Tribunal de Justicia del Estado de Colima - Lista de acuerdos ("Buscar por Fecha y Juzgado")
// https://stjcolima.gob.mx/#/listaAcuerdos
// La página manda un formulario (multipart) a https://stjcolima.gob.mx/listas/index.php/Lista_Acuerdos/index con
// cuie1=0, juzgado1=<110..127>, fecha1=AAAA-M-D, tab1=<sede> y recibe JSON [{Cuie, Fecha, Sentido, Juicio, Juzgado,
// actores1, demandados1}]. Sin registros responde un solo renglón "No se encontraron registros...".
// Catálogo (18 juzgados) tomado del código de la página: fuentes/colima_juzgados.json. Prefijo COL-.
// El expediente es el CUIE (p. ej. 26-0045-115A). OJO: el sitio responde 403 si se le pregunta rápido; por eso va
// de uno en uno con 2.5 s entre consultas, y ante un 403 espera un minuto.
import { UA, limpio, crearFila, leerCatalogo, acuerdo, limiteGuardado, hoyMexico } from './fuente-base.js';

const API = 'https://stjcolima.gob.mx/listas/index.php/Lista_Acuerdos/index';
export const PAGINA = 'https://stjcolima.gob.mx/#/listaAcuerdos';
export const ESTADO = 'Colima';
export const DESCRIPCION = 'Lista de acuerdos del Supremo Tribunal de Justicia del Estado de Colima';
export const PREFIJO = 'COL-';
export const GRUPOS = { col: { prefijo: PREFIJO, nombre: 'todo el estado' } };
export const es = (codigo) => String(codigo || '').startsWith(PREFIJO);
export { limiteGuardado };
export const TRABAJADORES = 1;
export const META = { km: 431, inicial: 'COL-111', abierto: 'Colima · Civiles y mercantiles', edictos: 'Periódico Oficial "El Estado de Colima"',
  fuente: `Fuente oficial: <a href="${PAGINA}" target="_blank" rel="noopener">Supremo Tribunal de Justicia del Estado de Colima</a>: 18 juzgados (Colima, Villa de Álvarez, Tecomán, Armería, Manzanillo y Tribunal Laboral). El número de expediente es el CUIE (por ejemplo 26-0045-115A). En los juzgados familiares muchas veces no se publican los nombres.` };

function materiaDe(j) {
  if (/Laboral/i.test(j.juzgado)) return 'Colima · Laborales';
  if (/Familiar/i.test(j.juzgado) && !/Civil/i.test(j.juzgado)) return 'Colima · Familiares';
  return 'Colima · Civiles y mercantiles';
}
const ORDEN = ['Colima · Civiles y mercantiles', 'Colima · Familiares', 'Colima · Laborales'];
let CATALOGO = null, TAB = new Map();
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  const lista = await leerCatalogo('colima_juzgados.json');
  TAB = new Map(lista.map((j) => [PREFIJO + j.codigo, j.codigo === '127' ? 'mzo' : j.tab]));
  CATALOGO = lista.map((j) => ({ materia_id: 600, materia: materiaDe(j), juzgado: j.juzgado, codigo: PREFIJO + j.codigo, estado: ESTADO }))
    .sort((a, b) => ORDEN.indexOf(a.materia) - ORDEN.indexOf(b.materia) || a.codigo.localeCompare(b.codigo));
  return CATALOGO;
}
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;

const conTurno = crearFila(1, 2500);
const fechaSitio = (f) => { const [a, m, d] = f.split('-'); return `${a}-${+m}-${+d}`; };
export async function obtenerLista(codigo, fecha) {
  await catalogo();
  const base = { codigo, fecha, url: PAGINA, noGuardar: fecha >= hoyMexico() };
  if (!TAB.has(codigo)) return { ...base, estado: 'error', detalle: 'juzgado de Colima desconocido' };
  let ultimoError = '';
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const fd = new FormData();
      fd.append('cuie1', '0'); fd.append('juzgado1', codigo.slice(PREFIJO.length)); fd.append('fecha1', fechaSitio(fecha)); fd.append('tab1', TAB.get(codigo));
      const r = await conTurno(() => fetch(API, { method: 'POST', body: fd, headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) }));
      if (r.status === 403) { ultimoError = 'el sitio de Colima pidió esperar (403)'; await new Promise((s) => setTimeout(s, 60000 * intento)); continue; }
      if (!r.ok) { ultimoError = `HTTP ${r.status}`; await new Promise((s) => setTimeout(s, 3000)); continue; }
      const datos = JSON.parse(await r.text());
      if (!Array.isArray(datos)) { ultimoError = 'respuesta inesperada del sitio de Colima'; continue; }
      const filas = datos.filter((x) => x && x.Cuie && !/No se encontraron/i.test(x.Cuie));
      if (!filas.length) return { ...base, estado: 'sin_lista', detalle: 'Sin acuerdos publicados ese día' };
      const acuerdos = filas.map((x) => acuerdo({ expediente: limpio(x.Cuie), juicio: limpio(x.Juicio), actor: limpio(x.actores1), demandado: limpio(x.demandados1), sintesis: limpio(x.Sentido) }));
      return { ...base, estado: 'ok', paginas: null, acuerdos, descargado: new Date().toISOString() };
    } catch (e) {
      ultimoError = e.name === 'TimeoutError' ? 'el sitio de Colima tardó demasiado' : e.message;
      await new Promise((s) => setTimeout(s, 3000));
    }
  }
  return { ...base, estado: 'error', detalle: ultimoError };
}
