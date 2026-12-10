// Fuente: Tribunal Superior de Justicia del Estado de Tlaxcala - Listado de acuerdos (notificaciones)
// http://notifica.tsjtlaxcala.gob.mx/ (solo http). Cada juzgado tiene su página (ej. familiar2.php) con un formulario
// sin captcha que manda POST a su propio archivo (ej. listado_fam2.php): buscarFecha=AAAA-MM-DD (fecha de
// publicación) y buscarExpediente (o buscarToca en salas civiles) vacío. Contesta una tabla: número, expediente,
// fecha del acuerdo, fecha de notificación y extracto. Sin resultados = alert("No Existen Resultados Disponibles").
// Catálogo (34 páginas) leído del menú y de cada formulario: fuentes/tlaxcala_juzgados.json. Prefijo TLAX-.
// No hay columna de partes: los nombres, si vienen, están dentro del extracto.
import { UA, limpio, crearFila, leerCatalogo, bonito, acuerdo, limiteGuardado, hoyMexico } from './fuente-base.js';

const BASE = 'http://notifica.tsjtlaxcala.gob.mx/';
export const PAGINA = BASE;
export const ESTADO = 'Tlaxcala';
export const DESCRIPCION = 'Listado de acuerdos del Tribunal Superior de Justicia del Estado de Tlaxcala';
export const PREFIJO = 'TLAX-';
export const GRUPOS = { tlax: { prefijo: PREFIJO, nombre: 'todo el estado' } };
export const es = (codigo) => String(codigo || '').startsWith(PREFIJO);
export { limiteGuardado };
export const META = { km: 426, inicial: 'TLAX-CIVIL1', abierto: 'Tlaxcala · Cuauhtémoc (capital)', edictos: 'Periódico Oficial del Gobierno del Estado de Tlaxcala',
  fuente: `Fuente oficial: <a href="${PAGINA}" target="_blank" rel="noopener">Tribunal Superior de Justicia del Estado de Tlaxcala (listado de acuerdos)</a>: 34 juzgados y ponencias de sala. Publica un extracto de cada acuerdo; no tiene columna de partes, así que la búsqueda por número de expediente es la más completa.` };

function materiaDe(j) {
  if (j.distrito === 'Tribunal Superior') return 'Tlaxcala · Salas';
  if (/PENAL|CONTROL|EJECUCION/i.test(j.juzgado)) return 'Tlaxcala · Penales';
  if (j.distrito === 'Cuauhtémoc') return 'Tlaxcala · Cuauhtémoc (capital)';
  return 'Tlaxcala · Resto del estado';
}
const ORDEN = ['Tlaxcala · Cuauhtémoc (capital)', 'Tlaxcala · Resto del estado', 'Tlaxcala · Penales', 'Tlaxcala · Salas'];
let CATALOGO = null, POR_CODIGO = new Map();
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  const lista = await leerCatalogo('tlaxcala_juzgados.json');
  POR_CODIGO = new Map(lista.map((j) => [PREFIJO + j.codigo, j]));
  CATALOGO = lista.map((j) => {
    let juzgado = bonito(j.juzgado, [[/Ejecucion/g, 'Ejecución'], [/Juicio O\.$/g, 'Juicio Oral'], [/ de Lo /g, ' de lo '], [/Sala-Ponencia/g, 'Ponencia']]);
    if (j.distrito !== 'Cuauhtémoc' && j.distrito !== 'Tribunal Superior' && !/Distrito/.test(juzgado)) juzgado += ` (Distrito de ${j.distrito})`;
    if (j.distrito === 'Cuauhtémoc' && !/Juzgado/.test(juzgado)) juzgado = `Juzgado ${juzgado}`;
    return { materia_id: 1100, materia: materiaDe(j), juzgado, codigo: PREFIJO + j.codigo, estado: ESTADO };
  }).sort((a, b) => ORDEN.indexOf(a.materia) - ORDEN.indexOf(b.materia));
  return CATALOGO;
}
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;

const conTurno = crearFila(2, 500);
const celdas = (tr) => [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => limpio(m[1].replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')));
export async function obtenerLista(codigo, fecha) {
  await catalogo();
  const j = POR_CODIGO.get(codigo);
  const base = { codigo, fecha, url: j ? BASE + j.pagina : PAGINA, noGuardar: fecha >= hoyMexico() };
  if (!j) return { ...base, estado: 'error', detalle: 'juzgado de Tlaxcala desconocido' };
  let ultimoError = '';
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const r = await conTurno(() => fetch(BASE + j.listado, { method: 'POST', signal: AbortSignal.timeout(60000),
        headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ [j.campo]: '', buscarFecha: fecha, buscar: ' BUSCAR ', listado: '' }) }));
      if (!r.ok) { ultimoError = `HTTP ${r.status}`; } else {
        const html = await r.text();
        if (/No Existen Resultados/i.test(html)) return { ...base, estado: 'sin_lista', detalle: 'Sin acuerdos publicados ese día' };
        const acuerdos = [];
        for (const tr of html.split(/<tr[\s>]/i).slice(1)) {
          const c = celdas(tr);
          if (c.length < 5 || !/^\d+$/.test(c[0])) continue;
          acuerdos.push(acuerdo({ expediente: c[1], sintesis: c[4], extra: [`Fecha del acuerdo: ${c[2]}`, `Fecha de notificación: ${c[3]}`] }));
        }
        if (acuerdos.length) return { ...base, estado: 'ok', paginas: null, acuerdos, descargado: new Date().toISOString() };
        return { ...base, estado: 'danado', detalle: 'La respuesta no trae la tabla esperada' };
      }
    } catch (e) {
      ultimoError = e.name === 'TimeoutError' ? 'el sitio de Tlaxcala tardó demasiado' : e.message;
    }
    await new Promise((s) => setTimeout(s, 3000 * intento));
  }
  return { ...base, estado: 'error', detalle: ultimoError };
}
