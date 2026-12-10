// Fuente: Poder Judicial del Estado de Tamaulipas - Tribunal Electrónico, "Listas de Acuerdos" (acceso libre)
// https://www.tribunalelectronico.gob.mx/TE/acceso-libre/listas-acuerdos/seleccione-municipio
// La página oficial de cada juzgado pide la lista de una fecha a un servicio JSON de la misma página
// (POST, sin captcha ni sesión):
//   https://www.tribunalelectronico.gob.mx/TE/acceso-libre/ajax.aspx/ConsultarListaAcuerdos
//   cuerpo {"juzgadoId":49,"materia":"C","mostrarSintesis":true,"fechaLista":"AAAA-MM-DD"}
// Catálogo (203 juzgados y salas de los 20 municipios con sede; sin órganos administrativos ni juzgados
// cerrados antes de nov-2016) en fuentes/tamaulipas_juzgados.json. En Lechuza Legal sus códigos llevan el
// prefijo TAM- seguido del número de juzgado y la materia (C civil, F familiar, P penal, L laboral): TAM-049C.
// Cada acuerdo trae tipo y número de expediente y una síntesis "JUICIO.- ACTOR VS. DEMANDADO". En penal el
// sitio oficial no muestra la síntesis (mostrarSintesis = materia !== "P", igual que su página): solo número.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hoyMexico } from './slp.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const API = 'https://www.tribunalelectronico.gob.mx/TE/acceso-libre/ajax.aspx/ConsultarListaAcuerdos';
export const PAGINA = 'https://www.tribunalelectronico.gob.mx/TE/acceso-libre/listas-acuerdos/seleccione-municipio';
export const ESTADO = 'Tamaulipas';
export const DESCRIPCION = 'Listas de acuerdos del Poder Judicial del Estado de Tamaulipas';
export const PREFIJO = 'TAM-';
const UA = 'LechuzaLegal/0.1 (consulta de listas publicas)';

export const GRUPOS = { tam: { prefijo: PREFIJO, nombre: 'todo el estado' } };
export const es = (codigo) => String(codigo || '').startsWith(PREFIJO);
export const grupo = (codigo) => (es(codigo) ? 'tam' : null);

const ORDEN = ['Tamaulipas · Civiles', 'Tamaulipas · Familiares', 'Tamaulipas · Penales', 'Tamaulipas · Laborales',
  'Tamaulipas · Juzgados menores', 'Tamaulipas · Salas (segunda instancia)'];
function materiaDe(j) {
  if (/Sala/i.test(j.juzgado)) return ORDEN[5];
  if (/Menor/i.test(j.juzgado)) return ORDEN[4];
  return { C: ORDEN[0], F: ORDEN[1], P: ORDEN[2], L: ORDEN[3] }[j.materia] || ORDEN[0];
}
const MUNI = { 'GONZÁLEZ': 'González', 'MIGUEL ALEMÁN': 'Miguel Alemán', 'RÍO BRAVO': 'Río Bravo', 'XICOTÉNCATL': 'Xicoténcatl' };
const municipio = (m) => MUNI[m] || m.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()).replace(/ (La|De) /g, (x) => x.toLowerCase());

let CATALOGO = null;
export async function catalogo() {
  if (CATALOGO) return CATALOGO;
  let lista = [];
  try { lista = JSON.parse(await fs.readFile(path.join(DIR, 'fuentes', 'tamaulipas_juzgados.json'), 'utf8')); } catch { return (CATALOGO = []); }
  const out = lista.map((j) => ({
    materia_id: 300, materia: materiaDe(j), codigo: PREFIJO + j.codigo, estado: ESTADO,
    juzgado: `${municipio(j.municipio)} · ${j.juzgado}${j.hasta ? ` (listas hasta el ${j.hasta.split('-').reverse().join('/')})` : ''}`,
  }));
  return (CATALOGO = out.sort((a, b) => ORDEN.indexOf(a.materia) - ORDEN.indexOf(b.materia) || a.juzgado.localeCompare(b.juzgado, 'es')));
}
export const nombre = (codigo) => (CATALOGO || []).find((j) => j.codigo === codigo)?.juzgado || codigo;

// Fila de espera propia: como máximo 2 consultas a la vez y 250 ms entre una y otra.
const MAX = 2, PAUSA = 250;
let enCurso = 0, ultimo = 0;
const fila = [];
async function turno() {
  if (enCurso >= MAX) await new Promise((r) => fila.push(r));
  enCurso++;
  const espera = PAUSA - (Date.now() - ultimo);
  ultimo = Date.now() + Math.max(0, espera);
  if (espera > 0) await new Promise((r) => setTimeout(r, espera));
}
function liberar() { enCurso--; const s = fila.shift(); if (s) s(); }

const limpio = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// Un acuerdo del servicio oficial -> formato común de Lechuza Legal
function convertir(a, penal) {
  const tipo = limpio(a.tipoExpediente?.nombre), num = limpio(a.numero), sintesis = limpio(a.sintesis), genero = limpio(a.seGenero);
  const m = num.match(/(\d+)\s*\/\s*(\d{4})/);
  // "EJECUTIVO MERCANTIL.- ACTOR S.A. DE C.V. VS. DEMANDADO"
  const corte = sintesis.indexOf('.- ');
  const juicio = corte > 0 && corte < 90 ? sintesis.slice(0, corte) : '';
  const resto = corte > 0 && corte < 90 ? sintesis.slice(corte + 3) : sintesis;
  const vs = resto.split(/\s+VS\.?\s*/i);
  const actor = vs.length === 2 ? limpio(vs[0]) : '', demandado = vs.length === 2 ? limpio(vs[1]) : '';
  const rel = a.numeroSeRelaciona ? `${limpio(a.tipoExpedienteSeRelaciona?.nombre)} ${limpio(a.numeroSeRelaciona)}`.trim() : '';
  return {
    expediente: m ? `${parseInt(m[1], 10)}/${m[2]}` : null,
    tipo_juicio: juicio || null,
    clase: genero.slice(0, 80) || null,
    partes: penal ? '(las listas penales no publican nombres)' : (actor || demandado ? [actor, demandado].filter(Boolean).join(' vs ') : resto),
    texto: [
      num ? `${tipo || 'Expediente'}: ${num}` : (a.folio ? `Folio: ${a.folio}` : ''),
      rel ? `Relacionado con: ${rel}` : '',
      juicio ? `Juicio: ${juicio}` : '',
      actor ? `Actor: ${actor}` : '', demandado ? `Demandado: ${demandado}` : '',
      !actor && !demandado && resto ? `Síntesis: ${resto}` : '',
      genero ? `Acuerdo: ${genero}` : '',
    ].filter(Boolean).join('\n'),
  };
}

// Las listas de los últimos días pueden completarse más tarde (la actualización diaria las vuelve a bajar).
export const limiteGuardado = () => new Date(Date.parse(hoyMexico() + 'T12:00:00Z') - 3 * 864e5).toISOString().slice(0, 10);

// Devuelve una "lista" con el mismo formato que slp.obtenerLista. La lista de hoy no se guarda.
export async function obtenerLista(codigo, fecha) {
  const m = es(codigo) && codigo.slice(PREFIJO.length).match(/^(\d{3})([CFPL])$/);
  if (!m) return { codigo, fecha, url: PAGINA, estado: 'error', detalle: 'juzgado de Tamaulipas desconocido' };
  const materia = m[2], penal = materia === 'P';
  const cuerpo = JSON.stringify({ juzgadoId: Number(m[1]), materia, mostrarSintesis: !penal, fechaLista: fecha });
  const base = { codigo, fecha, url: PAGINA, noGuardar: fecha >= hoyMexico() };
  let ultimoError = '';
  for (let intento = 1; intento <= 2; intento++) {
    await turno();
    try {
      const r = await fetch(API, { method: 'POST', body: cuerpo, signal: AbortSignal.timeout(60000),
        headers: { 'User-Agent': UA, 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' } });
      if (!r.ok) { ultimoError = `HTTP ${r.status}`; continue; }
      const d = (await r.json())?.d;
      if (!d || !Array.isArray(d.acuerdos)) { ultimoError = 'respuesta inesperada del servicio de Tamaulipas'; continue; }
      if (d.error) { ultimoError = limpio(d.error); continue; }
      if (!d.acuerdos.length) return { ...base, estado: 'sin_lista', detalle: 'Lista de acuerdos no liberada para esa fecha' };
      return { ...base, estado: 'ok', paginas: null, acuerdos: d.acuerdos.map((a) => convertir(a, penal)), descargado: new Date().toISOString() };
    } catch (e) {
      ultimoError = e.name === 'TimeoutError' ? 'el servicio de Tamaulipas tardó demasiado' : e.message;
    } finally { liberar(); }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return { ...base, estado: 'error', detalle: ultimoError };
}
