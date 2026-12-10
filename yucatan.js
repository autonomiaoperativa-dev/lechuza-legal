// Fuente: Poder Judicial del Estado de Yucatán - Lista de acuerdos (Ágora)
// https://www.pjyucatan.gob.mx/secciones/php/consulta_de_listados/consulta_agora
// La página manda POST a https://www.pjyucatan.gob.mx/agora/consulta_agora con fncAccion=consultaAgora, id=<clave>,
// fechaIni y fechaFin (AAAA-MM-DD; hasta 5 años) y recibe JSON {status, totalCount, data:[{fecha, numero, documento,
// nombre, juicio, resolucion}]}. Para no repetir consultas se pide el MES completo de un juzgado una sola vez (se guarda
// en memoria unos minutos) y se reparte por día. Catálogo (42 claves; 111-113 son el mismo juzgado en dos turnos) del
// select "cmbDependencias": fuentes/yucatan_juzgados.json. Prefijo YUC-.
import { UA, limpio, crearFila, leerCatalogo, bonito, acuerdo, limiteGuardado, hoyMexico } from './fuente-base.js';

const API = 'https://www.pjyucatan.gob.mx/agora/consulta_agora';
export const PAGINA = 'https://www.pjyucatan.gob.mx/secciones/php/consulta_de_listados/consulta_agora';
export const ESTADO = 'Yucatán';
export const DESCRIPCION = 'Lista de acuerdos del Poder Judicial del Estado de Yucatán';
export const PREFIJO = 'YUC-';
export const GRUPOS = { yuc: { prefijo: PREFIJO, nombre: 'todo el estado' } };
export const es = (codigo) => String(codigo || '').startsWith(PREFIJO);
export { limiteGuardado };
export const META = { km: 1185, inicial: 'YUC-205', abierto: 'Yucatán · Mérida · Civiles y mercantiles', edictos: 'Diario Oficial del Gobierno del Estado de Yucatán',
  fuente: `Fuente oficial: <a href="${PAGINA}" target="_blank" rel="noopener">Poder Judicial del Estado de Yucatán (Ágora)</a>: 42 juzgados, salas y tribunales laborales. Los juzgados de oralidad familiar 8°, 9° y 10° comparten clave con su turno vespertino.` };

function materiaDe(j) {
  const n = j.juzgado.toUpperCase();
  if (/SALA/.test(n)) return 'Yucatán · Salas del Tribunal Superior';
  if (/LABORAL/.test(n)) return 'Yucatán · Laborales';
  if (/MIXTO|UMÁN|KANAS|PROGRESO|TEKAX|VALLADOLID|TIZ|TICUL|MOTUL|IZAMAL/.test(n)) return 'Yucatán · Resto del estado (mixtos)';
  if (/FAM/.test(n)) return 'Yucatán · Mérida · Familiares';
  return 'Yucatán · Mérida · Civiles y mercantiles';
}
const ORDEN = ['Yucatán · Mérida · Civiles y mercantiles', 'Yucatán · Mérida · Familiares', 'Yucatán · Resto del estado (mixtos)', 'Yucatán · Laborales', 'Yucatán · Salas del Tribunal Superior'];
const ACENTOS = [[/Septimo/g, 'Séptimo'], [/\bJuzg\b\.? ?/g, 'Juzgado '], [/Merc\b\.?/g, 'Mercantil'], [/Fam\b\.?/g, 'Familiar'], [/Civ\b\.?/g, 'Civil'],
  [/Proced\b\.?|Proc\b\.?/g, 'Procedimientos'], [/Escrit\b/g, 'Escritos'], [/Tiz\. ?Yuc\.?/gi, 'Tizimín'], [/[.,]? ?Yuc\b\.?/gi, ''], [/ de Lo /g, ' de lo '],
  [/ ?(?:del )?1 ?[°º]? ?Dje\b/gi, ''], [/ ?[123] ?[°º] ?Dje\b ?-? ?/gi, ' - '], [/ -(?=\S)/g, ' - '], [/[ ,-]+$/g, ''], [/Mercantil y Laboral| L$/g, ' y Laboral'],
  [/y y Laboral/g, 'y Laboral'], [/ del Tsj$/g, ''], [/ en Materia Mercantil 1$/g, ' en Materia Mercantil'], [/Vespertino/g, 'vespertino'], [/(\d)([°º])(?=\S)/g, '$1$2 '], [/ del Es$/g, ' del Estado'], [/Familiary/g, 'Familiar y'], [/ ?- ?ticul\.?/gi, ' - Ticul'],
  [/Orales-| Mercantil-/g, (x) => x.replace('-', ' - ')], [/Mercantil (Umán|Kanasín)$/g, 'Mercantil - $1']];
let CATALOGO = null;
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  const lista = await leerCatalogo('yucatan_juzgados.json');
  CATALOGO = lista.map((j) => ({ materia_id: 900, materia: materiaDe(j), juzgado: bonito(j.juzgado, ACENTOS).replace(/\s+/g, ' ').replace(/\s+,/g, ','), codigo: PREFIJO + j.codigo, estado: ESTADO }))
    .sort((a, b) => ORDEN.indexOf(a.materia) - ORDEN.indexOf(b.materia) || a.juzgado.localeCompare(b.juzgado, 'es'));
  return CATALOGO;
}
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;

const conTurno = crearFila(2, 500);
const ultimoDia = (a, m) => new Date(Date.UTC(+a, +m, 0)).getUTCDate();
async function consulta(id, ini, fin) {
  let error = '';
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const r = await conTurno(() => fetch(API, { method: 'POST', signal: AbortSignal.timeout(90000),
        headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' },
        body: new URLSearchParams({ fncAccion: 'consultaAgora', id, fechaIni: ini, fechaFin: fin }) }));
      if (!r.ok) { error = `HTTP ${r.status}`; } else {
        const j = JSON.parse(await r.text());
        if (Array.isArray(j?.data)) return j.data;
        if (/sin resultados/i.test(j?.msg || '')) return [];
        error = limpio(j?.msg || 'respuesta inesperada del sitio de Yucatán').slice(0, 120);
      }
    } catch (e) { error = e.name === 'TimeoutError' ? 'el sitio de Yucatán tardó demasiado' : e.message; }
    await new Promise((s) => setTimeout(s, 3000 * intento));
  }
  throw new Error(error);
}
// Mes completo de un juzgado -> Map(fecha -> filas)
const MESES = new Map();
function mes(id, aaaamm) {
  const k = `${id}|${aaaamm}`;
  if (MESES.has(k)) return MESES.get(k);
  const [a, m] = aaaamm.split('-');
  const p = consulta(id, `${aaaamm}-01`, `${aaaamm}-${String(ultimoDia(a, m)).padStart(2, '0')}`).then((filas) => {
    const porDia = new Map();
    for (const f of filas) { const d = String(f.fecha || '').slice(0, 10); if (!porDia.has(d)) porDia.set(d, []); porDia.get(d).push(f); }
    return porDia;
  });
  MESES.set(k, p);
  p.catch(() => MESES.delete(k));
  setTimeout(() => MESES.delete(k), 15 * 60000).unref?.();
  return p;
}

export async function obtenerLista(codigo, fecha) {
  const base = { codigo, fecha, url: PAGINA, noGuardar: fecha >= hoyMexico() };
  try {
    const filas = (await mes(codigo.slice(PREFIJO.length), fecha.slice(0, 7))).get(fecha) || [];
    if (!filas.length) return { ...base, estado: 'sin_lista', detalle: 'Sin acuerdos publicados ese día' };
    const acuerdos = filas.map((x) => acuerdo({ expediente: limpio(x.numero), juicio: limpio(x.juicio), partes: limpio(x.nombre), sintesis: limpio(x.resolucion),
      extra: x.documento ? [`Documento: ${limpio(x.documento)}`] : [] }));
    return { ...base, estado: 'ok', paginas: null, acuerdos, descargado: new Date().toISOString() };
  } catch (e) {
    return { ...base, estado: 'error', detalle: e.message };
  }
}
