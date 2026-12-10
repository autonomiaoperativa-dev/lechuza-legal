// Fuente: Poder Judicial del Estado de Aguascalientes - MAJAT, "Lista de acuerdos"
// http://serviciosweb.poderjudicialags.gob.mx/Majat/Acuerdos/ListaDeAcuerdos
// La página pide los acuerdos de un juzgado, su materia y una fecha a un servicio JSON:
//   .../Majat/Acuerdos/GetListaDeAcuerdos?areaID=<juzgado>&grupoAreaMateriaID=<materia>&fechaPublicacion=DD/MM/AAAA&tipoListaID=1
// Catálogo (49 juzgados; algunos con dos materias = 61 códigos) armado del select #selArea y de
// /Majat/Administrador/GetGrupoMateriasPorAreaID; guardado en fuentes/aguascalientes_juzgados.json.
// Códigos en Lechuza Legal: AGS-<juzgado>G<materia>, por ejemplo AGS-7G17 = Juzgado Primero Civil.
// Trae expediente, naturaleza (juicio), partes (actor VS demandado) y extracto. Algunos acuerdos salen
// como SECRETO (sin partes ni texto). Historia desde 2016 o antes.
import { UA, limpio, crearFila, leerCatalogo, bonito, acuerdo, limiteGuardado, hoyMexico } from './fuente-base.js';

const API = 'http://serviciosweb.poderjudicialags.gob.mx/Majat/Acuerdos/GetListaDeAcuerdos';
export const PAGINA = 'http://serviciosweb.poderjudicialags.gob.mx/Majat/Acuerdos/ListaDeAcuerdos';
export const ESTADO = 'Aguascalientes';
export const DESCRIPCION = 'Listas de acuerdos del Poder Judicial del Estado de Aguascalientes';
export const PREFIJO = 'AGS-';
export const GRUPOS = { ags: { prefijo: PREFIJO, nombre: 'todo el estado' } };
export const es = (codigo) => String(codigo || '').startsWith(PREFIJO);
export { limiteGuardado };
export const META = { km: 138, inicial: 'AGS-7G17', abierto: 'Aguascalientes · Civiles', edictos: 'Periódico Oficial del Estado de Aguascalientes',
  fuente: `Fuente oficial: <a href="${PAGINA}" target="_blank" rel="noopener">Poder Judicial del Estado de Aguascalientes (MAJAT)</a>: 49 juzgados, tribunales y salas de todo el estado. Algunos acuerdos se publican como SECRETO, sin partes ni texto.` };

function materiaDe(j) {
  const n = j.juzgado;
  if (/SALA|SUPREMO|SEGUNDA INSTANCIA|SECRETARIA GENERAL/i.test(n)) return 'Aguascalientes · Salas y segunda instancia';
  if (/MIXTO/i.test(n)) return 'Aguascalientes · Juzgados mixtos (resto del estado)';
  if (/LABORAL/i.test(n)) return 'Aguascalientes · Laborales';
  if (/MERCANTIL/i.test(n)) return 'Aguascalientes · Mercantiles';
  if (/CIVIL/i.test(n)) return 'Aguascalientes · Civiles';
  if (/FAMILIAR/i.test(n)) return 'Aguascalientes · Familiares';
  return 'Aguascalientes · Penales';
}
const ORDEN = ['Aguascalientes · Civiles', 'Aguascalientes · Mercantiles', 'Aguascalientes · Familiares', 'Aguascalientes · Juzgados mixtos (resto del estado)',
  'Aguascalientes · Laborales', 'Aguascalientes · Penales', 'Aguascalientes · Salas y segunda instancia'];
const ACENTOS = [[/Pabellon\b/g, 'Pabellón'], [/Jesus Maria/g, 'Jesús María'], [/Rincon\b/g, 'Rincón'], [/Ejecucion/g, 'Ejecución'],
  [/Preparacion/g, 'Preparación'], [/Gestion/g, 'Gestión'], [/1a\. +Instancia/g, 'Primera Instancia'], [/Secretaria General/g, 'Secretaría General'],
  [/\(([a-z][^)]*)\)$/i, (m) => m.toLowerCase()]];
let CATALOGO = null, POR_CODIGO = new Map();
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  const lista = await leerCatalogo('aguascalientes_juzgados.json');
  CATALOGO = lista.map((j) => ({ materia_id: 300, materia: materiaDe(j), juzgado: bonito(j.juzgado, ACENTOS), codigo: PREFIJO + j.codigo, estado: ESTADO }))
    .sort((a, b) => ORDEN.indexOf(a.materia) - ORDEN.indexOf(b.materia));
  POR_CODIGO = new Map(lista.map((j) => [PREFIJO + j.codigo, j]));
  return CATALOGO;
}
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;

const conTurno = crearFila(2, 300);
const ddmmaaaa = (f) => f.split('-').reverse().join('/');

function convertir(a) {
  const secreto = /^SECRETO$/i.test(limpio(a.Naturaleza));
  return acuerdo({ expediente: a.Documento, juicio: secreto ? 'SECRETO' : a.Naturaleza, partes: secreto ? '' : a.Partes, sintesis: a.Extracto });
}

export async function obtenerLista(codigo, fecha) {
  await catalogo();
  const j = POR_CODIGO.get(codigo);
  if (!j) return { codigo, fecha, url: PAGINA, estado: 'error', detalle: 'juzgado de Aguascalientes desconocido' };
  const url = `${API}?areaID=${j.area}&grupoAreaMateriaID=${j.grupo}&fechaPublicacion=${ddmmaaaa(fecha)}&tipoListaID=1`;
  const base = { codigo, fecha, url: PAGINA, noGuardar: fecha >= hoyMexico() };
  let ultimoError = '';
  for (let intento = 1; intento <= 2; intento++) {
    try {
      const r = await conTurno(() => fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(60000) }));
      if (!r.ok) { ultimoError = `HTTP ${r.status}`; continue; }
      const t = await r.json();
      const lista = t?.Data?.Acuerdos;
      if (Array.isArray(lista) && lista.length) return { ...base, estado: 'ok', paginas: null, acuerdos: lista.map(convertir), descargado: new Date().toISOString() };
      if (t && (Array.isArray(lista) || /no se encontr|sin acuerdos|no hay/i.test(t.Message || ''))) return { ...base, estado: 'sin_lista', detalle: 'Sin acuerdos publicados ese día' };
      ultimoError = 'respuesta inesperada: ' + limpio(t?.Message).slice(0, 120);
    } catch (e) {
      ultimoError = e.name === 'TimeoutError' ? 'el servicio de Aguascalientes tardó demasiado' : e.message;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return { ...base, estado: 'error', detalle: ultimoError };
}
