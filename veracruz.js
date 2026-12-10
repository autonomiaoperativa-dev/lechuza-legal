// Fuente: Poder Judicial del Estado de Veracruz - Consulta de listas de acuerdos (desde el 1/01/2026)
// https://consultas.pjeveracruz.gob.mx/consultas/ListasAcuerdos (aplicación Laravel, sin captcha).
// Al abrir la página da un token (meta csrf-token) y cookies de sesión. La búsqueda por fecha es
// POST /ListasAcuerdos/search?optionSearch=date&distrito=<D>&juzgado=<J>&tipo=&numero=&fecha=AAAA-MM-DD&nombre=
// con cabecera X-CSRF-TOKEN y cuerpo de DataTables (draw, start, length): JSON {total, data[]} con expediente,
// asunto, resolución, síntesis, actores y demandados por separado. El juzgado es obligatorio.
// Catálogo (POST /ListasAcuerdos/<distrito>/juzgados): fuentes/veracruz_juzgados.json (56 juzgados). Prefijo VER-.
// Las listas anteriores a 2026 vienen del sistema anterior (desde 2026-12-10):
// https://consultas.pjeveracruz.gob.mx/consultas/listajuzgados, misma idea: token csrf + cookies, y
// POST /consultas/lista/juzgados/search?optionSearch=date&distrito=<D>&juzgado=<J>&fecha=AAAA-MM-DD... con cuerpo
// DataTables (draw, start, length, page): JSON paginado {total, data[]} con numero, asunto, resolucion, destino,
// sintesis, actores, demandados, fechaautorizada. Tiene listas desde ~2010. Los distritos van numerados distinto, pero
// el id de cada juzgado es el mismo en ambos sistemas (la reforma de 2026 solo renumeró los nombres: "Segundo" ->
// "Primero Civil"). Catálogo: fuentes/veracruz_juzgados_anterior.json (106; 51 ya no existen: "hasta 2025").
// Ojo: el sitio rechaza (403) a programas sin User-Agent propio; usamos el UA de fuente-base.
import { UA, limpio, crearFila, leerCatalogo, bonito, acuerdo, limiteGuardado, hoyMexico } from './fuente-base.js';

const BASE = 'https://consultas.pjeveracruz.gob.mx/consultas/ListasAcuerdos';
const ANTERIOR = 'https://consultas.pjeveracruz.gob.mx/consultas/listajuzgados';
const CORTE = '2026-01-01'; // antes de esta fecha se usa el sistema anterior
export const PAGINA = BASE;
export const ESTADO = 'Veracruz';
export const DESCRIPCION = 'Listas de acuerdos de los juzgados del Poder Judicial del Estado de Veracruz';
export const PREFIJO = 'VER-';
export const TRABAJADORES = 2;
export const GRUPOS = { ver: { prefijo: PREFIJO, nombre: 'todo el estado' } };
export const es = (codigo) => String(codigo || '').startsWith(PREFIJO);
export { limiteGuardado };
export const META = { km: 513, inicial: 'VER-72', abierto: 'Veracruz · Xalapa', edictos: 'Gaceta Oficial del Estado de Veracruz',
  fuente: `Fuente oficial: <a href="${PAGINA}" target="_blank" rel="noopener">Poder Judicial del Estado de Veracruz (listas de acuerdos)</a>: 56 juzgados civiles, familiares, mercantiles y penales tradicionales. Desde 2026 se consulta el sistema nuevo; los años anteriores, el <a href="${ANTERIOR}" target="_blank" rel="noopener">sistema anterior</a> (incluye 51 juzgados que ya no existen).` };

const titulo = (s) => bonito(limpio(s).replace(/\s+/g, ' '), [[/ de Primera Instancia/g, ''], [/,? Con Residencia( en)?/g, ' en'], [/Ciud Judicial/g, 'Ciudad Judicial'], [/, Con Competencia/g, ', con competencia'], [/ de Justicia Familiar/g, ' Familiar'], [/Martinez/g, 'Martínez'], [/Minatitlan/g, 'Minatitlán']]);
let CATALOGO = null, POR_CODIGO = new Map(), VIEJOS = new Map();
const ORDEN = ['Veracruz · Xalapa', 'Veracruz · Puerto de Veracruz', 'Veracruz · Resto del estado', 'Veracruz · Juzgados anteriores (solo hasta 2025)'];
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  const lista = await leerCatalogo('veracruz_juzgados.json');
  const anterior = await leerCatalogo('veracruz_juzgados_anterior.json');
  POR_CODIGO = new Map(lista.map((j) => [PREFIJO + j.codigo, j]));
  VIEJOS = new Map(anterior.map((j) => [PREFIJO + j.codigo, j]));
  const cerrados = anterior.filter((j) => !POR_CODIGO.has(PREFIJO + j.codigo)).map((j) => {
    let juzgado = titulo(j.juzgado);
    if (!/ en /.test(juzgado)) juzgado += ` (${bonito(j.distrito_nombre, [])})`;
    return { materia_id: 1300, materia: ORDEN[3], juzgado: juzgado + ' · hasta 2025', codigo: PREFIJO + j.codigo, estado: ESTADO };
  });
  CATALOGO = lista.map((j) => {
    const dist = bonito(j.distrito_nombre, [[/Cordoba/g, 'Córdoba'], [/Panuco/g, 'Pánuco'], [/San Ándres/g, 'San Andrés']]);
    let juzgado = titulo(j.juzgado);
    if (!/ en /.test(juzgado)) juzgado += ` (${dist})`;
    return { materia_id: 1300, materia: j.distrito === 20 ? 'Veracruz · Xalapa' : j.distrito === 19 ? 'Veracruz · Puerto de Veracruz' : 'Veracruz · Resto del estado', juzgado, codigo: PREFIJO + j.codigo, estado: ESTADO };
  }).concat(cerrados).sort((a, b) => ORDEN.indexOf(a.materia) - ORDEN.indexOf(b.materia) || a.juzgado.localeCompare(b.juzgado, 'es'));
  return CATALOGO;
}
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;

// Sesión (token + cookies), renovada cada 30 minutos o si el sitio la rechaza
const SESIONES = {};
async function sesion(nueva = false, pagina = BASE) {
  const SESION = SESIONES[pagina];
  if (SESION && !nueva && Date.now() - SESION.t < 30 * 60000) return SESION.p;
  const p = (async () => {
    const r = await fetch(pagina, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) });
    const html = await r.text();
    const token = (html.match(/name="csrf-token" content="([^"]+)"/) || [])[1];
    if (!token) throw new Error('el sitio de Veracruz no entregó el token de consulta');
    return { token, cookies: r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') };
  })();
  SESIONES[pagina] = { t: Date.now(), p };
  p.catch(() => { delete SESIONES[pagina]; });
  return p;
}

const conTurno = crearFila(1, 600);
export async function obtenerLista(codigo, fecha) {
  await catalogo();
  if (fecha < CORTE) return listaAnterior(codigo, fecha);
  const j = POR_CODIGO.get(codigo);
  const base = { codigo, fecha, url: PAGINA, noGuardar: fecha >= hoyMexico() };
  if (!j) return VIEJOS.has(codigo) ? { ...base, estado: 'sin_lista', detalle: 'Este juzgado solo tiene listas hasta 2025' } : { ...base, estado: 'error', detalle: 'juzgado de Veracruz desconocido' };
  let error = '';
  for (let intento = 1; intento <= 4; intento++) {
    try {
      const s = await sesion(intento > 1 && /419|token|sesión/.test(error));
      const q = new URLSearchParams({ optionSearch: 'date', distrito: String(j.distrito), juzgado: j.codigo, tipo: '', numero: '', fecha, nombre: '' });
      const r = await conTurno(() => fetch(`${BASE}/search?${q}`, { method: 'POST', signal: AbortSignal.timeout(90000),
        headers: { 'User-Agent': UA, Cookie: s.cookies, 'X-CSRF-TOKEN': s.token, 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ draw: '1', start: '0', length: '5000', 'search[value]': '' }) }));
      if (r.status === 419) { error = 'HTTP 419 (sesión vencida)'; continue; }
      if (r.status === 429) { error = 'el sitio de Veracruz pidió esperar (429)'; await new Promise((x) => setTimeout(x, 60000 * intento)); continue; }
      if (!r.ok) { error = `HTTP ${r.status}`; } else {
        const json = await r.json();
        const datos = (json.data || []).filter((d) => !d.lista_acuerdos_fechalista || d.lista_acuerdos_fechalista.slice(0, 10) === fecha);
        if (!datos.length) return { ...base, estado: 'sin_lista', detalle: 'Sin acuerdos publicados ese día' };
        const acuerdos = datos.map((d) => acuerdo({
          expediente: `${limpio(d.numero_encabezado)}`, juicio: limpio(d.documento_asunto),
          actor: limpio(d.documento_actores), demandado: limpio(d.documento_demandados),
          sintesis: limpio(d.lista_acuerdos_sintesis || d.lista_acuerdos_resolucion),
          extra: [d.tipo_encabezado && d.tipo_encabezado !== 'EXPEDIENTE' ? `Tipo: ${limpio(d.tipo_encabezado)}` : '', d.lista_acuerdos_promociones ? `Promociones: ${limpio(d.lista_acuerdos_promociones)}` : '',
            d.lista_acuerdos_resolucion && d.lista_acuerdos_sintesis ? `Resolución: ${limpio(d.lista_acuerdos_resolucion)}` : ''].filter(Boolean) }));
        return { ...base, estado: 'ok', paginas: null, acuerdos, descargado: new Date().toISOString() };
      }
    } catch (e) { error = e.name === 'TimeoutError' ? 'el sitio de Veracruz tardó demasiado' : e.message; }
    await new Promise((x) => setTimeout(x, 3000 * intento));
  }
  return { ...base, estado: 'error', detalle: error };
}

// Sistema anterior (listas hasta el 31/12/2025)
const comas = (x) => limpio(x).replace(/\s*,\s*/g, ', ').replace(/,\s*$/, '');
async function listaAnterior(codigo, fecha) {
  const j = VIEJOS.get(codigo);
  const base = { codigo, fecha, url: ANTERIOR, noGuardar: false };
  if (!j) return { ...base, estado: 'sin_lista', detalle: 'Este juzgado no existía en el sistema anterior de Veracruz' };
  let error = '';
  for (let intento = 1; intento <= 4; intento++) {
    try {
      const s = await sesion(intento > 1 && /419|token|sesión/.test(error), ANTERIOR);
      const q = new URLSearchParams({ optionSearch: 'date', distrito: String(j.distrito), juzgado: j.codigo, tipo: '', numero: '', fecha, tipoparte: '1', nombre: '', browser: '', browserVersion: '' });
      const r = await conTurno(() => fetch(`https://consultas.pjeveracruz.gob.mx/consultas/lista/juzgados/search?${q}`, { method: 'POST', signal: AbortSignal.timeout(90000),
        headers: { 'User-Agent': UA, Cookie: s.cookies, 'X-CSRF-TOKEN': s.token, 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ draw: '1', start: '0', length: '5000', page: '1' }) }));
      if (r.status === 419) { error = 'HTTP 419 (sesión vencida)'; continue; }
      if (r.status === 429) { error = 'el sitio de Veracruz pidió esperar (429)'; await new Promise((x) => setTimeout(x, 60000 * intento)); continue; }
      if (!r.ok) { error = `HTTP ${r.status}`; } else {
        const json = await r.json();
        const todos = json.data || [];
        if ((json.total || 0) > todos.length) { error = `el sitio entregó ${todos.length} de ${json.total} acuerdos`; } else {
          const datos = todos.filter((d) => !d.fechaautorizada || d.fechaautorizada.slice(0, 10) === fecha);
          if (!datos.length) return { ...base, estado: 'sin_lista', detalle: 'Sin acuerdos publicados ese día' };
          const acuerdos = datos.map((d) => acuerdo({
            expediente: limpio(d.numero), juicio: limpio(d.asunto), actor: comas(d.actores), demandado: comas(d.demandados),
            sintesis: limpio(d.sintesis || d.resolucion),
            extra: [d.tipo && d.tipo !== 'EXPEDIENTE' ? `Tipo: ${limpio(d.tipo)}` : '', d.promocion ? `Promociones: ${limpio(d.promocion)}` : '',
              d.resolucion && d.sintesis ? `Resolución: ${limpio(d.resolucion)}` : '', d.destino ? `Destino: ${limpio(d.destino)}` : '',
              d.juzgado ? `Juzgado (nombre anterior): ${limpio(d.juzgado)}` : ''].filter(Boolean) }));
          return { ...base, estado: 'ok', paginas: null, acuerdos, descargado: new Date().toISOString() };
        }
      }
    } catch (e) { error = e.name === 'TimeoutError' ? 'el sitio de Veracruz tardó demasiado' : e.message; }
    await new Promise((x) => setTimeout(x, 3000 * intento));
  }
  return { ...base, estado: 'error', detalle: error };
}
