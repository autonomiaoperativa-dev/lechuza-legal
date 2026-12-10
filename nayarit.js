// Fuente: Tribunal Superior de Justicia del Estado de Nayarit - Boletín judicial (Tribunal Virtual)
// https://tribunalvirtual-tsjnay.gob.mx/boletin
// La página pide los acuerdos de una fecha (todo el estado, 25 por página) a:
//   https://tribunalvirtual-tsjnay.gob.mx/boletin/buscar?filtrar_por=fecha_acuerdo&fecha_acuerdo=AAAA-MM-DD&page=N
// (responde JSON {ok, html, total, page, pages}; el html es una tabla). Para no hacer una consulta por juzgado,
// se baja el día completo una sola vez (se guarda en memoria unos minutos) y se reparte cada renglón a su juzgado
// por el nombre. Catálogo (85 juzgados y salas) del <select id="juzgado">: fuentes/nayarit_juzgados.json. Prefijo NAY-.
// Trae expediente, materia, tipo de registro y un resumen corto. NO publica nombres de las partes: sirve para buscar
// por número de expediente.
import { UA, limpio, crearFila, leerCatalogo, bonito, acuerdo, limiteGuardado, hoyMexico } from './fuente-base.js';

const API = 'https://tribunalvirtual-tsjnay.gob.mx/boletin/buscar';
export const PAGINA = 'https://tribunalvirtual-tsjnay.gob.mx/boletin';
export const ESTADO = 'Nayarit';
export const DESCRIPCION = 'Boletín judicial del Tribunal Superior de Justicia del Estado de Nayarit';
export const PREFIJO = 'NAY-';
export const TRABAJADORES = 2;
export const GRUPOS = { nay: { prefijo: PREFIJO, nombre: 'todo el estado' } };
export const es = (codigo) => String(codigo || '').startsWith(PREFIJO);
export { limiteGuardado };
export const META = { km: 410, inicial: 'NAY-1', abierto: 'Nayarit · Tepic · Civiles y mercantiles', edictos: 'Periódico Oficial del Estado de Nayarit',
  fuente: `Fuente oficial: <a href="${PAGINA}" target="_blank" rel="noopener">Tribunal Superior de Justicia del Estado de Nayarit (boletín judicial)</a>: 85 juzgados y salas. No publica los nombres de las partes: busca por número de expediente.` };

const clave = (s) => limpio(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
function materiaDe(j) {
  const n = clave(j.juzgado);
  if (j.instancia !== 'PRIMERA INSTANCIA' || /^SALA|CONSEJO/.test(n)) return 'Nayarit · Salas y segunda instancia';
  if (/LABORAL/.test(n)) return 'Nayarit · Laborales';
  if (/PENAL|EJECUCION|ADOLESCENT|ORALIDAD PARA/.test(n)) return 'Nayarit · Penales';
  if (/FAMILIA|PENSIONES|SUCESIONES/.test(n) && !/MIXTO/.test(n)) return 'Nayarit · Tepic · Familiares';
  if (/RAMO (CIVIL|MERCANTIL)|ORALIDAD MERCANTIL/.test(n)) return 'Nayarit · Tepic · Civiles y mercantiles';
  return 'Nayarit · Resto del estado (civiles y mixtos)';
}
const ORDEN = ['Nayarit · Tepic · Civiles y mercantiles', 'Nayarit · Tepic · Familiares', 'Nayarit · Resto del estado (civiles y mixtos)',
  'Nayarit · Penales', 'Nayarit · Laborales', 'Nayarit · Salas y segunda instancia'];
const ACENTOS = [[/Bahia\b/g, 'Bahía'], [/Ixtlan\b/g, 'Ixtlán'], [/Jesus Maria/g, 'Jesús María'], [/Ejecucion/g, 'Ejecución'], [/Ahuacatlan/g, 'Ahuacatlán'],
  [/Amatlan/g, 'Amatlán'], [/Camotlan/g, 'Camotlán'], [/Bucerias/g, 'Bucerías'], [/Jurisdiccion/g, 'Jurisdicción'], [/ +del Estado +Nayarit/g, ''],
  [/ +Nayarit$/g, ''], [/Estatado/g, 'Estado'], [/Justica/g, 'Justicia']];
let CATALOGO = null, POR_NOMBRE = new Map();
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  const lista = await leerCatalogo('nayarit_juzgados.json');
  // dos opciones con el mismo nombre (Las Varas Mixto 57 y 59) se tratan como un solo juzgado: el primero
  const vistos = new Set();
  const unicos = lista.filter((j) => { const k = clave(j.juzgado); if (vistos.has(k)) return false; vistos.add(k); return true; });
  POR_NOMBRE = new Map(unicos.map((j) => [clave(j.juzgado), PREFIJO + j.codigo]));
  CATALOGO = unicos.map((j) => ({ materia_id: 400, materia: materiaDe(j), juzgado: bonito(j.juzgado, ACENTOS), codigo: PREFIJO + j.codigo, estado: ESTADO }))
    .sort((a, b) => ORDEN.indexOf(a.materia) - ORDEN.indexOf(b.materia) || a.juzgado.localeCompare(b.juzgado, 'es'));
  return CATALOGO;
}
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;

const conTurno = crearFila(1, 1500); // el sitio responde 429 si se le pregunta rápido
const H = { 'User-Agent': UA, Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' };
const celda = (tr, cls) => limpio((tr.match(new RegExp(`class="[^"]*${cls}[^"]*"[^>]*>([\\s\\S]*?)</td>`)) || [])[1]?.replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' '));
async function pagina(fecha, n) {
  let error = '';
  for (let intento = 1; intento <= 5; intento++) {
    try {
      const r = await conTurno(() => fetch(`${API}?filtrar_por=fecha_acuerdo&fecha_acuerdo=${fecha}&page=${n}`, { headers: H, signal: AbortSignal.timeout(60000) }));
      if (r.status === 429) { error = "el boletín de Nayarit pidió esperar (429)"; await new Promise((s) => setTimeout(s, 60000 * intento)); continue; }
      if (!r.ok) { error = `HTTP ${r.status}`; } else {
        const j = await r.json();
        if (j && typeof j.html === 'string') return j;
        error = 'respuesta inesperada del boletín de Nayarit';
      }
    } catch (e) { error = e.name === 'TimeoutError' ? 'el boletín de Nayarit tardó demasiado' : e.message; }
    await new Promise((r) => setTimeout(r, 2000 * intento));
  }
  throw new Error(error);
}
// Día completo -> Map(código -> [acuerdos]). Se guarda en memoria para los demás juzgados del mismo día.
const DIAS = new Map();
function diaCompleto(fecha) {
  if (DIAS.has(fecha)) return DIAS.get(fecha);
  const p = (async () => {
    await catalogo();
    const primera = await pagina(fecha, 1);
    const paginas = [primera];
    for (let n = 2; n <= (primera.pages || 1); n++) paginas.push(await pagina(fecha, n));
    const porJuzgado = new Map();
    let sinJuzgado = 0;
    for (const pg of paginas) {
      for (const tr of pg.html.split(/<tr[\s>]/).slice(1)) {
        if (!/table-expediente/.test(tr)) continue;
        const cod = POR_NOMBRE.get(clave(celda(tr, 'table-juzgado')));
        if (!cod) { sinJuzgado++; continue; }
        const materia = celda(tr, 'table-materia'), tipo = celda(tr, 'table-registro');
        const a = acuerdo({ expediente: celda(tr, 'table-expediente'), juicio: [materia, tipo].filter(Boolean).join(' · '), sintesis: celda(tr, 'table-resumen') });
        if (!porJuzgado.has(cod)) porJuzgado.set(cod, []);
        porJuzgado.get(cod).push(a);
      }
    }
    return { porJuzgado, total: primera.total || 0, sinJuzgado };
  })();
  DIAS.set(fecha, p);
  p.catch(() => DIAS.delete(fecha));
  setTimeout(() => DIAS.delete(fecha), 10 * 60000).unref?.();
  return p;
}
export const _diaCompleto = diaCompleto; // para pruebas

export async function obtenerLista(codigo, fecha) {
  const base = { codigo, fecha, url: PAGINA, noGuardar: fecha >= hoyMexico() };
  try {
    const d = await diaCompleto(fecha);
    const lista = d.porJuzgado.get(codigo);
    if (lista?.length) return { ...base, estado: 'ok', paginas: null, acuerdos: lista, descargado: new Date().toISOString() };
    return { ...base, estado: 'sin_lista', detalle: d.total ? 'Ese juzgado no publicó acuerdos ese día' : 'Sin acuerdos publicados ese día' };
  } catch (e) {
    return { ...base, estado: 'error', detalle: e.message };
  }
}
