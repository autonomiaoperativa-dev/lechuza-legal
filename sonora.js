// Fuente: Supremo Tribunal de Justicia del Estado de Sonora - Lista de acuerdos
// https://stjsonora.gob.mx/Publicaciones/ListaAcuerdos
// La página pide los datos a https://stjsonora.gob.mx/api/ListaAcuerdos.php?IdUnidad=<clave>&TipoConsulta=Fecha&Fecha=AAAA-MM-DD
// (JSON {error, resultado:[{TipoAsunto, Asunto, Anio, Secretaria, Partes, Sintesis, ...}]}). Catálogo (85 órganos) del
// <select id="IdUnidad"> de la misma página: fuentes/sonora_juzgados.json. Prefijo SON-.
// "Partes" trae el tipo de juicio y los nombres juntos: "JURISDICCIÓN VOLUNTARIA CIVIL - ACCIÓN ....- NOMBRE".
import { UA, limpio, crearFila, leerCatalogo, bonito, acuerdo, limiteGuardado, hoyMexico } from './fuente-base.js';

const API = 'https://stjsonora.gob.mx/api/ListaAcuerdos.php';
export const PAGINA = 'https://stjsonora.gob.mx/Publicaciones/ListaAcuerdos';
export const ESTADO = 'Sonora';
export const DESCRIPCION = 'Lista de acuerdos del Supremo Tribunal de Justicia del Estado de Sonora';
export const PREFIJO = 'SON-';
export const GRUPOS = { son: { prefijo: PREFIJO, nombre: 'todo el estado' } };
export const es = (codigo) => String(codigo || '').startsWith(PREFIJO);
export { limiteGuardado };
export const META = { km: 1260, inicial: 'SON-152', abierto: 'Sonora · Hermosillo · Civiles y mercantiles', edictos: 'Boletín Oficial del Gobierno del Estado de Sonora',
  fuente: `Fuente oficial: <a href="${PAGINA}" target="_blank" rel="noopener">Supremo Tribunal de Justicia del Estado de Sonora</a>: 85 juzgados, tribunales y salas de todo el estado.` };

function materiaDe(j) {
  const n = j.juzgado.toUpperCase();
  if (/TRIBUNAL COLEGIADO|TRIBUNAL UNITARIO|SECRETARIA GENERAL|DISCIPLINA|^SALA/.test(n)) return 'Sonora · Tribunales de segunda instancia y salas';
  if (/LABORAL/.test(n)) return 'Sonora · Laborales';
  if (/PENAL|EJECUCI|ADOLESCENTES/.test(n) && !/MIXTO|FAMILIAR/.test(n)) return 'Sonora · Penales';
  const lugar = j.municipio === 'Hermosillo' ? 'Hermosillo' : j.municipio === 'Cajeme' ? 'Cajeme (Ciudad Obregón)' : 'Resto del estado';
  if (lugar === 'Resto del estado') return 'Sonora · Resto del estado (civiles, familiares y mixtos)';
  return /FAMILIAR/.test(n) && !/CIVIL/.test(n) ? `Sonora · ${lugar} · Familiares` : `Sonora · ${lugar} · Civiles y mercantiles`;
}
const ORDEN = ['Sonora · Hermosillo · Civiles y mercantiles', 'Sonora · Hermosillo · Familiares', 'Sonora · Cajeme (Ciudad Obregón) · Civiles y mercantiles',
  'Sonora · Cajeme (Ciudad Obregón) · Familiares', 'Sonora · Resto del estado (civiles, familiares y mixtos)', 'Sonora · Penales', 'Sonora · Laborales',
  'Sonora · Tribunales de segunda instancia y salas'];
const ACENTOS = [[/Ejecucion/g, 'Ejecución'], [/Obregon/g, 'Obregón'], [/Rio Colorado/g, 'Río Colorado'], [/Inmobi/g, 'Inmobi'],
  [/ de Primera Instancia/g, ''], [/ del Distrito Judicial de /g, ' de '], [/ Lo /g, ' lo '], [/Extincion/g, 'Extinción'], [/, Sonora.?$/g, '']];
let CATALOGO = null;
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  const lista = await leerCatalogo('sonora_juzgados.json');
  CATALOGO = lista.map((j) => ({ materia_id: 800, materia: materiaDe(j), juzgado: bonito(j.juzgado, ACENTOS), codigo: PREFIJO + j.codigo, estado: ESTADO }))
    .sort((a, b) => ORDEN.indexOf(a.materia) - ORDEN.indexOf(b.materia) || a.juzgado.localeCompare(b.juzgado, 'es'));
  return CATALOGO;
}
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;

// "JUICIO ORDINARIO CIVIL - ACCIÓN X.- ACTOR VS DEMANDADO" -> juicio y partes
function partir(s) {
  const t = limpio(s);
  const i = t.indexOf('.-');
  if (i > 0 && i < 200) return { juicio: t.slice(0, i).trim(), partes: t.slice(i + 2).trim() };
  return { juicio: '', partes: t };
}
const conTurno = crearFila(2, 300);
export async function obtenerLista(codigo, fecha) {
  const url = `${API}?IdUnidad=${codigo.slice(PREFIJO.length)}&TipoConsulta=Fecha&Fecha=${fecha}`;
  const base = { codigo, fecha, url: PAGINA, noGuardar: fecha >= hoyMexico() };
  let ultimoError = '';
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const r = await conTurno(() => fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(60000) }));
      if (!r.ok) { ultimoError = `HTTP ${r.status}`; } else {
        const j = await r.json();
        if (j && j.error) { ultimoError = String(j.error).slice(0, 120); } else {
          const filas = Array.isArray(j?.resultado) ? j.resultado : [];
          if (!filas.length) return { ...base, estado: 'sin_lista', detalle: 'Sin acuerdos publicados ese día' };
          const acuerdos = filas.map((x) => {
            const { juicio, partes } = partir(x.Partes);
            const num = `${parseInt(x.Asunto, 10)}/${x.Anio}${x.Bis && x.Bis !== '0' ? ' Bis' : ''}`;
            const extra = [x.TipoAsunto && `Tipo: ${limpio(x.TipoAsunto)}${x.IsCuadernillo === '1' ? ' (cuadernillo)' : ''}`, x.Secretaria && `Secretaría: ${limpio(x.Secretaria)}`,
              x.Acumulado && `Acumulado: ${limpio(x.Acumulado)}`].filter(Boolean);
            return acuerdo({ expediente: num, juicio, partes, sintesis: x.Sintesis, extra });
          });
          return { ...base, estado: 'ok', paginas: null, acuerdos, descargado: new Date().toISOString() };
        }
      }
    } catch (e) {
      ultimoError = e.name === 'TimeoutError' ? 'el sitio de Sonora tardó demasiado' : e.message;
    }
    await new Promise((s) => setTimeout(s, 3000 * intento));
  }
  return { ...base, estado: 'error', detalle: ultimoError };
}
