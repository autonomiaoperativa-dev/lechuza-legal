// Fuente: Tribunal Superior de Justicia del Estado de Chihuahua - Tribunal Virtual > Listas
// http://www.stj.gob.mx/tribunal-virtual/listas.php (el sitio nuevo https://www.tsj.gob.mx/pj/ enlaza aquí)
// Juzgados de cada distrito (1-15): POST get-tribunal.php?type=listas&id=<n>; clave de 11 dígitos por juzgado.
// Lista de un día: GET temp-cargalista.php?base=<clave>&fecha=<D/M/AAAA> (HTML en latin1; sin lista = página vacía).
// Catálogo (236 juzgados y salas): fuentes/chihuahua_juzgados.json. Prefijo CHIH-.
// Cada renglón: "<b> 3 C 115/26</b> Juicio: ... Acrdo: ... Partes: ACTOR VS. DEMANDADO" (año del expediente en 2 dígitos).
// Sitio viejo y lento: de 2 en 2 con pausa.
import { UA, limpio, crearFila, leerCatalogo, bonito, acuerdo, limiteGuardado, hoyMexico } from './fuente-base.js';

const BASE = 'http://www.stj.gob.mx/tribunal-virtual/';
export const PAGINA = BASE + 'listas.php';
export const ESTADO = 'Chihuahua';
export const DESCRIPCION = 'Listas de acuerdos del Tribunal Superior de Justicia del Estado de Chihuahua';
export const PREFIJO = 'CHIH-';
export const GRUPOS = { chih: { prefijo: PREFIJO, nombre: 'todo el estado' } };
export const es = (codigo) => String(codigo || '').startsWith(PREFIJO);
export { limiteGuardado };
export const META = { km: 884, inicial: 'CHIH-31319000101', abierto: 'Chihuahua · Morelos (Chihuahua capital) · Civiles y mercantiles', edictos: 'Periódico Oficial del Estado de Chihuahua',
  fuente: `Fuente oficial: <a href="${PAGINA}" target="_blank" rel="noopener">Tribunal Superior de Justicia del Estado de Chihuahua (Tribunal Virtual)</a>: 236 juzgados y salas de los 15 distritos (Morelos = Chihuahua capital, Bravos = Ciudad Juárez).` };

const DISTRITOS = { 1: 'Abraham González (Delicias)', 2: 'Andrés del Río (Guachochi)', 3: 'Arteaga (Chínipas)', 4: 'Benito Juárez (Cuauhtémoc)', 5: 'Bravos (Ciudad Juárez)',
  6: 'Camargo', 7: 'Galeana (Nuevo Casas Grandes)', 8: 'Guerrero', 9: 'Hidalgo (Parral)', 10: 'Jiménez', 11: 'Manuel Ojinaga', 12: 'Mina (Guadalupe y Calvo)',
  13: 'Morelos (Chihuahua capital)', 14: 'Rayón (Ocampo)', 15: 'Salas del Tribunal Superior' };
function materiaDe(j) {
  const n = j.juzgado.toUpperCase();
  if (j.distrito_id === 15 || /\bSALA\b/.test(n)) return 'Chihuahua · Salas';
  const d = DISTRITOS[j.distrito_id] || j.distrito;
  const tipo = /PENAL|GARANT|ORAL|ADOLESC|EJECUCI|ADICCIONES|EXTERNOS/.test(n) && !/MIXTO EN MAT|CIVIL Y FAM/.test(n) ? 'Penales'
    : /FAMILIAR|FAM\.|MED\. PROT/.test(n) && !/CIVIL|CIV/.test(n) ? 'Familiares' : 'Civiles y mercantiles';
  if (j.distrito_id === 13 || j.distrito_id === 5) return `Chihuahua · ${d} · ${tipo}`;
  return tipo === 'Penales' ? 'Chihuahua · Resto del estado · Penales' : 'Chihuahua · Resto del estado · Civiles, familiares y mixtos';
}
const ORDEN = ['Chihuahua · Morelos (Chihuahua capital) · Civiles y mercantiles', 'Chihuahua · Morelos (Chihuahua capital) · Familiares',
  'Chihuahua · Bravos (Ciudad Juárez) · Civiles y mercantiles', 'Chihuahua · Bravos (Ciudad Juárez) · Familiares',
  'Chihuahua · Resto del estado · Civiles, familiares y mixtos', 'Chihuahua · Morelos (Chihuahua capital) · Penales', 'Chihuahua · Bravos (Ciudad Juárez) · Penales',
  'Chihuahua · Resto del estado · Penales', 'Chihuahua · Salas'];
const ACENTOS = [[/Ú(?=ptimo)/gi, 'é'], [/Ë/g, 'ó'], [/Ju-rez/gi, 'Juárez'], [/Ejecucion/g, 'Ejecución'], [/Garantias/g, 'Garantías'], [/Garantia\b/g, 'Garantía'],
  [/Septimo/g, 'Séptimo'], [/Decimo/g, 'Décimo'], [/Juarez/g, 'Juárez'], [/Jimenez/g, 'Jiménez'], [/Rayon/g, 'Rayón'], [/Matéria/g, 'Materia'], [/Gnlz/g, 'González'],
  [/Gonzalez/g, 'González'], [/Cuauhtemoc/g, 'Cuauhtémoc'], [/Serdan/g, 'Serdán'], [/ Chihuahua$/g, ''], [/ De Lo /g, ' de lo '], [/ Lo /g, ' lo ']];
let CATALOGO = null;
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  const lista = await leerCatalogo('chihuahua_juzgados.json');
  CATALOGO = lista.map((j) => {
    const materia = materiaDe(j);
    let juzgado = bonito(j.juzgado, ACENTOS).replace(/,\s*$/, '');
    if (!/Morelos|Bravos|Salas/.test(materia)) juzgado += ` (${DISTRITOS[j.distrito_id]})`;
    return { materia_id: 700, materia, juzgado, codigo: PREFIJO + j.codigo, estado: ESTADO };
  }).sort((a, b) => ORDEN.indexOf(a.materia) - ORDEN.indexOf(b.materia));
  return CATALOGO;
}
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;

const texto = (h) => h.replace(/<\/?br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"');
// "7/25" -> "7/2025"; "115/2026" se queda
const expCompleto = (e) => e.replace(/^(\d+)\/(\d{2})$/, (_, n, a) => `${n}/${+a > 60 ? '19' : '20'}${a}`);
// El número puede venir solo ("<b> 3 C 115/26</b>") o seguido de "Acrdo:" dentro de la misma negrita (salas)
const RE_RENGLON = /<b>\s*\d+\s+([A-Z]{0,3})\s+(\d+\/\d{2,4})(?=\s*(?:<\/b>|Acrdo:))/g;
export function separar(html) {
  if (/Crystal Report Viewer/i.test(html)) return separarReporte(html);
  const idx = [...html.matchAll(RE_RENGLON)];
  return idx.map((m, i) => {
    const fin = i + 1 < idx.length ? idx[i + 1].index : html.length;
    const t = texto(html.slice(m.index + m[0].length, fin));
    const campo = (re) => limpio((t.match(re) || [])[1] || '');
    const juicio = campo(/Juicio:\s*([\s\S]*?)(?=Acrdo:|Acuerdo:|Partes:|$)/i);
    const sintesis = campo(/(?:Acrdo|Acuerdo):\s*([\s\S]*?)(?=Partes:|$)/i);
    const partes = campo(/Partes:\s*([\s\S]*)$/i).replace(/\s*,\s*$/, '');
    const a = acuerdo({ expediente: expCompleto(m[2]), juicio, partes, sintesis, extra: m[1] ? [`Clave: ${m[1]}`] : [] });
    return a;
  });
}

// Juzgados por audiencias: reporte de Crystal Reports con cada texto en un <div> posicionado. Por renglón: partes
// (izquierda) y juicio (derecha) a la misma altura que el expediente "E_4/24"; después viene el acuerdo "Ad.- ...".
const ENT = { aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', amp: '&', nbsp: ' ', quot: '"' };
const ent = (s) => s.replace(/&#x200E;/gi, '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&([a-zA-Z]+);/g, (x, n) => ENT[n] ?? x);
export function separarReporte(html) {
  const p = [...html.matchAll(/<div class="[^"]*" style="top:(\d+)px;left:(\d+)px;[^"]*">([\s\S]*?)<\/div>/g)]
    .map((m) => ({ top: +m[1], left: +m[2], t: limpio(ent(m[3].replace(/<[^>]+>/g, ''))) })).filter((x) => x.t);
  const out = [];
  p.forEach((x, i) => {
    const m = x.t.match(/^([A-Z]{1,3})_(\d+\/\d{2,4})$/);
    if (!m) return;
    const misma = p.slice(Math.max(0, i - 4), i).filter((y) => y.top === x.top);
    const partes = misma.find((y) => y.left < 400)?.t || '';
    const juicio = misma.find((y) => y.left >= 400)?.t || '';
    let sintesis = '';
    for (let k = i + 1; k < Math.min(p.length, i + 8); k++) {
      if (/^[A-Z]{1,3}_\d+\//.test(p[k].t)) break;
      if (p[k].left > 150 && p[k].left < 400 && !/^\d+$/.test(p[k].t)) { sintesis = p[k].t.replace(/^Ad\.-\s*/, ''); break; }
    }
    out.push(acuerdo({ expediente: expCompleto(m[2]), juicio, partes, sintesis, extra: [`Clave: ${m[1]}`] }));
  });
  return out;
}

const conTurno = crearFila(2, 400);
export async function obtenerLista(codigo, fecha) {
  const [a, m, d] = fecha.split('-');
  const url = `${BASE}temp-cargalista.php?base=${codigo.slice(PREFIJO.length)}&fecha=${+d}/${+m}/${a}`;
  const base = { codigo, fecha, url, noGuardar: fecha >= hoyMexico() };
  let ultimoError = '';
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const r = await conTurno(() => fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) }));
      if (!r.ok) { ultimoError = `HTTP ${r.status}`; } else {
        const html = new TextDecoder('latin1').decode(await r.arrayBuffer());
        const acuerdos = separar(html);
        if (acuerdos.length) return { ...base, estado: 'ok', paginas: null, acuerdos, descargado: new Date().toISOString() };
        // página vacía (~200 bytes) = ese día no hubo lista
        if (texto(html).replace(/\s+/g, '').length < 40) return { ...base, estado: 'sin_lista', detalle: 'Sin lista publicada ese día' };
        return { ...base, estado: 'danado', detalle: 'La lista no tiene renglones con el formato esperado' };
      }
    } catch (e) {
      ultimoError = e.name === 'TimeoutError' ? 'el sitio de Chihuahua tardó demasiado' : e.message;
    }
    await new Promise((s) => setTimeout(s, 3000 * intento));
  }
  return { ...base, estado: 'error', detalle: ultimoError };
}
export const urlLista = (codigo, fecha) => { const [a, m, d] = fecha.split('-'); return `${BASE}temp-cargalista.php?base=${codigo.slice(PREFIJO.length)}&fecha=${+d}/${+m}/${a}`; };
