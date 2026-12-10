// Fuente: Poder Judicial del Estado de Campeche - Tribunal Virtual, Listas de acuerdos (SIGELEX)
// https://tribunalvirtual.poderjudicialcampeche.gob.mx/listas-acuerdos-sigelex/busqueda_fecha/ (Django, sin captcha).
// Se abre la página para tomar el token CSRF (campo csrfmiddlewaretoken + cookie csrftoken) y se manda POST con
// selection_distrito (alias, ej. CAMPECHE), selection_juzgado (id), selection_materia=0 (todas) y selection_date.
// Dos formatos de respuesta:
//  - hasta 2025: tabla HTML con "Expediente:", "Asunto:" y "Acuerdo:" (sin partes);
//  - desde 2026 (SICE): uno o más <iframe> del visor PJDocs; el texto sale del JSON
//    https://apis.poderjudicialcampeche.gob.mx/pjdocs/documento/panel-pjdocs-api/documento/documento_firmado/<uuid>/
//    (campo "texto", ~4 MB por lista por las imágenes): "1.- EXPEDIENTE. 277/23-2024/1C-I. JUICIO, ACTOR EN CONTRA DE
//    DEMANDADO. ACUERDO.- ...". Catálogo embebido en la página (67 juzgados, 5 distritos): fuentes/campeche_juzgados.json.
import { UA, limpio, crearFila, leerCatalogo, acuerdo, limiteGuardado, hoyMexico } from './fuente-base.js';

const BASE = 'https://tribunalvirtual.poderjudicialcampeche.gob.mx/listas-acuerdos-sigelex/busqueda_fecha/';
const DOC = 'https://apis.poderjudicialcampeche.gob.mx/pjdocs/documento/panel-pjdocs-api/documento/documento_firmado/';
export const PAGINA = BASE;
export const ESTADO = 'Campeche';
export const DESCRIPCION = 'Listas de acuerdos del Tribunal Virtual del Poder Judicial del Estado de Campeche';
export const PREFIJO = 'CAM-';
export const TRABAJADORES = 2;
export const GRUPOS = { cam: { prefijo: PREFIJO, nombre: 'todo el estado' } };
export const es = (codigo) => String(codigo || '').startsWith(PREFIJO);
export { limiteGuardado };
export const META = { km: 1115, inicial: 'CAM-25', abierto: 'Campeche · Campeche', edictos: 'Periódico Oficial del Estado de Campeche',
  fuente: `Fuente oficial: <a href="${PAGINA}" target="_blank" rel="noopener">Tribunal Virtual del Poder Judicial de Campeche (listas de acuerdos SIGELEX)</a>: 67 juzgados y salas en 5 distritos. Hasta 2025 las listas no traen partes; desde 2026 sí.` };

const DIST = { CAMPECHE: 'Campeche', CARMEN: 'Carmen', 'ESCÁRCEGA': 'Escárcega', 'HECELCHAKÁN': 'Hecelchakán', CANDELARIA: 'Candelaria' };
const ORDEN = Object.values(DIST).map((d) => `Campeche · ${d}`);
let CATALOGO = null, POR_CODIGO = new Map();
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  const lista = await leerCatalogo('campeche_juzgados.json');
  POR_CODIGO = new Map(lista.map((j) => [PREFIJO + j.codigo, j]));
  CATALOGO = lista.map((j) => ({ materia_id: 1600, materia: `Campeche · ${DIST[j.distrito] || j.distrito}`,
    juzgado: j.distrito === 'CAMPECHE' || j.juzgado.includes('(') ? j.juzgado : `${j.juzgado} (${DIST[j.distrito] || j.distrito})`, codigo: PREFIJO + j.codigo, estado: ESTADO }))
    .sort((a, b) => ORDEN.indexOf(a.materia) - ORDEN.indexOf(b.materia));
  return CATALOGO;
}
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;

const ENT = { nbsp: ' ', amp: '&', quot: '"', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', uuml: 'ü', deg: '°' };
// "277/23-2024/1C-I" (número/ejercicio judicial/secretaría) -> 277/2024; el número completo queda en el texto
const expCam = (x) => { const e = limpio(x); const m = e.match(/^(\d+)\/(\d{2})-(\d{4})/); return { expediente: m ? `${m[1]}/${m[3]}` : e, extra: m ? [`Número completo: ${e}`] : [] }; };
const ent = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&([a-zA-Z]+);/g, (x, n) => ENT[n] ?? x);
const conTurno = crearFila(1, 700);
let SESION = null;
async function sesion(nueva) {
  if (SESION && !nueva && Date.now() - SESION.t < 30 * 60000) return SESION.p;
  const p = (async () => {
    const r = await conTurno(() => fetch(BASE, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) }));
    const html = await r.text();
    const token = (html.match(/name="csrfmiddlewaretoken" value="([^"]+)"/) || [])[1];
    if (!token) throw new Error('el sitio de Campeche no entregó el token de consulta');
    return { token, cookies: r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') };
  })();
  SESION = { t: Date.now(), p };
  p.catch(() => { SESION = null; });
  return p;
}
// Formato 2026: texto de la lista firmada
function separarDocumento(html) {
  const t = ent(html.replace(/<img[^>]*>/g, '').replace(/<\/(tr|p|div)>/gi, '\n').replace(/<\/td>/gi, ' ').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/[ \t]+/g, ' ');
  const out = [];
  for (const m of t.matchAll(/(?:^|\n)\s*\d{1,4}\s*\.-\s*\n?\s*(?:EXPEDIENTE|TOCA|EXHORTO|CUADERNO|CAUSA|CARPETA)[^.\n]*?\.\s*([^\s.]+)\.\s*([^\n]+)/gi)) {
    const resto = m[2];
    const [cab, ...acu] = resto.split(/\.\s*ACUERDO\s*\.-\s*/i);
    const pj = cab.match(/^(.*?),\s*(.*)$/);
    const ex = expCam(m[1]);
    out.push(acuerdo({ expediente: ex.expediente, extra: ex.extra, juicio: pj ? pj[1] : cab, partes: pj ? pj[2].replace(/ EN CONTRA DE /i, ' VS ') : '', sintesis: acu.join('. ').replace(/\.?\s*NOTIF[IÍ]QUESE Y C[UÚ]MPLASE\.?\s*$/i, '') }));
  }
  return out;
}
// Formato hasta 2025: tabla
function separarTabla(html) {
  return [...html.matchAll(/<strong>\s*Expediente:\s*<\/strong>([\s\S]*?)<\/td>/gi)].map((m) => {
    const c = ent(m[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''));
    const exp = limpio(c.split('\n')[0]);
    const ex = expCam(exp);
    return acuerdo({ expediente: ex.expediente, extra: ex.extra, juicio: limpio((c.match(/Asunto:\s*([^\n]*)/) || [])[1]), sintesis: limpio((c.match(/Acuerdo:\s*([\s\S]*)/) || [])[1]) });
  });
}

export async function obtenerLista(codigo, fecha) {
  await catalogo();
  const j = POR_CODIGO.get(codigo);
  const base = { codigo, fecha, url: PAGINA, noGuardar: fecha >= hoyMexico() };
  if (!j) return { ...base, estado: 'error', detalle: 'juzgado de Campeche desconocido' };
  let error = '';
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const s = await sesion(intento > 1);
      const r = await conTurno(() => fetch(BASE, { method: 'POST', signal: AbortSignal.timeout(90000),
        headers: { 'User-Agent': UA, Cookie: s.cookies, Referer: BASE, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ csrfmiddlewaretoken: s.token, selection_distrito: j.distrito, selection_juzgado: j.codigo, selection_materia: '0', selection_date: fecha }) }));
      if (!r.ok) { error = `HTTP ${r.status}`; throw new Error(error); }
      const html = await r.text();
      if (/No se encontraron datos/i.test(html)) return { ...base, estado: 'sin_lista', detalle: 'Sin lista publicada ese día' };
      const acuerdos = separarTabla(html);
      const docs = [...html.matchAll(/pjdocs\/iframe\/visor\/documento\/([0-9a-f-]{36})/g)].map((m) => m[1]);
      for (const uuid of docs) {
        const d = await conTurno(() => fetch(DOC + uuid + '/', { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(180000) }));
        if (!d.ok) throw new Error(`documento de Campeche: HTTP ${d.status}`);
        acuerdos.push(...separarDocumento((await d.json()).texto || ''));
      }
      if (!acuerdos.length) {
        if (docs.length) return { ...base, estado: 'danado', detalle: 'La lista firmada no trae renglones legibles' };
        return { ...base, estado: 'sin_lista', detalle: 'Sin acuerdos ese día' };
      }
      return { ...base, url: docs.length ? `https://apps.poderjudicialcampeche.gob.mx/pjdocs/iframe/visor/documento/${docs[0]}` : PAGINA, estado: 'ok', paginas: null, acuerdos, descargado: new Date().toISOString() };
    } catch (e) {
      error = e.name === 'TimeoutError' ? 'el sitio de Campeche tardó demasiado' : e.message;
      await new Promise((x) => setTimeout(x, 3000 * intento));
    }
  }
  return { ...base, estado: 'error', detalle: error };
}
