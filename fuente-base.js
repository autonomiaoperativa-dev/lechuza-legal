// Piezas comunes para los módulos de cada estado (aguascalientes.js, durango.js...).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hoyMexico } from './slp.js';

export const DIR = path.dirname(fileURLToPath(import.meta.url));
export const UA = 'LechuzaLegal/0.1 (consulta de listas publicas)';
export const limpio = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
// "0054/2026-AMP" -> "54/2026"
export function normExp(s) {
  const m = String(s || '').match(/(\d+)\s*\/\s*(\d{4})/);
  if (m) return `${parseInt(m[1], 10)}/${m[2]}`;
  // CUIE de Colima: "26-0045-115A" = expediente 45/2026 de ese juzgado
  const c = String(s || '').trim().match(/^(\d{2})-(\d{1,5})-\d{3}[A-Za-z]?$/);
  return c ? `${parseInt(c[2], 10)}/20${c[1]}` : null;
}
export const restarDias = (fecha, n) => new Date(Date.parse(fecha + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);
// Lo de los últimos días puede completarse más tarde (la actualización diaria lo vuelve a bajar)
export const limiteGuardado = () => restarDias(hoyMexico(), 3);
export { hoyMexico };

// Fila de espera: como máximo `max` consultas a la vez y `pausa` ms entre una y otra (para no saturar el sitio oficial)
export function crearFila(max = 2, pausa = 250) {
  let enCurso = 0, ultimo = 0;
  const espera = [];
  return async function conTurno(fn) {
    if (enCurso >= max) await new Promise((r) => espera.push(r));
    enCurso++;
    const falta = pausa - (Date.now() - ultimo);
    ultimo = Date.now() + Math.max(0, falta);
    if (falta > 0) await new Promise((r) => setTimeout(r, falta));
    try { return await fn(); } finally { enCurso--; const s = espera.shift(); if (s) s(); }
  };
}

export async function leerCatalogo(archivo) {
  try { return JSON.parse(await fs.readFile(path.join(DIR, 'fuentes', archivo), 'utf8')); } catch { return []; }
}

// Título bonito para nombres que vienen en MAYÚSCULAS
export function bonito(s, acentos = []) {
  let t = limpio(s).toLowerCase()
    .replace(/(^|[\s(-])\S/g, (c) => c.toUpperCase()).replace(/ (De|Del|La|Las|Los|En|Y|E|Con) /g, (m) => m.toLowerCase())
    .replace(/\b(\d)(O|Ro|Er|Do|To|Vo|No)\b/g, (m, n, s2) => n + s2.toLowerCase());
  for (const [re, b] of [[/\bJuzgado\b/g, 'Juzgado'], [/\bUnica\b/g, 'Única'], [/\bOrganos\b/g, 'Órganos'], ...acentos]) t = t.replace(re, b);
  return t;
}

// Arma el texto y los campos de un acuerdo en el formato común
export function acuerdo({ expediente, juicio, actor, demandado, partes, promovente, sintesis, extra = [] }) {
  const exp = limpio(expediente);
  const p = limpio(partes) || [limpio(actor), limpio(demandado)].filter(Boolean).join(' VS ') || (promovente ? `Promovente: ${limpio(promovente)}` : '');
  const s = limpio(sintesis);
  return {
    expediente: normExp(exp),
    tipo_juicio: limpio(juicio) || null,
    clase: s.slice(0, 80) || null,
    partes: p,
    texto: [`Expediente: ${exp}`, juicio ? `Juicio: ${limpio(juicio)}` : '', p ? `Partes: ${p}` : '', ...extra, `Acuerdo: ${s}`].filter(Boolean).join('\n'),
  };
}
