// Registro de estados de Lechuza Legal. San Luis Potosí (slp.js) es la base: sus códigos no llevan guion.
// Cada estado extra es un módulo que exporta: es(codigo), ESTADO, DESCRIPCION, GRUPOS {clave: {prefijo, nombre}},
// PAGINA, catalogo(), obtenerLista(codigo, fecha), limiteGuardado(), nombre(codigo).
// Aquí se le agregan los datos para la pantalla. Para sumar un estado: importar su módulo y agregar una entrada
// (en orden de cercanía a San Luis Potosí). Lo demás (Buscar, Antecedentes, PDF, archivo, enlaces) sale de aquí.
import * as jalisco from './jalisco.js';
import * as zacatecas from './zacatecas.js';
import * as tamaulipas from './tamaulipas.js';
import * as aguascalientes from './aguascalientes.js';
import * as nayarit from './nayarit.js';
import * as durango from './durango.js';
import * as colima from './colima.js';
import * as chihuahua from './chihuahua.js';
import * as sonora from './sonora.js';
import * as yucatan from './yucatan.js';
import * as morelos from './morelos.js';
import * as tlaxcala from './tlaxcala.js';
import * as puebla from './puebla.js';
import * as veracruz from './veracruz.js';
import * as guerrero from './guerrero.js';
import * as bcs from './bcs.js';
import * as campeche from './campeche.js';
import * as michoacan from './michoacan.js';

const enlace = (url, texto) => `<a href="${url}" target="_blank" rel="noopener">${texto}</a>`;

export const SLP = {
  ESTADO: 'SLP', nombre_largo: 'San Luis Potosí', titulo: 'San Luis Potosí · Listas de acuerdos', inicial: '1C', abierto: 'Juzgados Civiles',
  PAGINA: 'https://www.stjslp.gob.mx/Acuerdos/Index', DESCRIPCION: 'Listas de acuerdos del Poder Judicial del Estado de San Luis Potosí',
  fuente: `Fuente oficial: ${enlace('https://www.stjslp.gob.mx/Acuerdos/Index', 'Poder Judicial del Estado de SLP')}. Se publican a las 8:00 de cada día hábil.`,
  edictos: 'Periódico Oficial del Estado de San Luis Potosí',
};

// Orden = cercanía a San Luis Potosí (km en línea recta entre capitales)
export const EXTRA = [
  { m: aguascalientes }, // datos de pantalla en aguascalientes.js (META)
  { m: zacatecas, km: 178, inicial: 'ZAC-1CZ', abierto: 'Zacatecas · Capital · Civiles', edictos: 'Periódico Oficial del Gobierno del Estado de Zacatecas',
    fuente: `Fuente oficial: ${enlace('https://www.tsjzac.gob.mx/consulta_acuerdos.html', 'Poder Judicial del Estado de Zacatecas')}: 64 juzgados de todo el estado. Solo publica el nombre de quien presentó el escrito (promovente), no actor y demandado: la búsqueda por número de expediente es la más completa.` },
  { m: tamaulipas, km: 258, inicial: 'TAM-049C', abierto: 'Tamaulipas · Civiles', edictos: 'Periódico Oficial del Estado de Tamaulipas',
    fuente: `Fuente oficial: ${enlace('https://www.tribunalelectronico.gob.mx/TE/acceso-libre/listas-acuerdos/seleccione-municipio', 'Poder Judicial del Estado de Tamaulipas (Tribunal Electrónico)')}: 203 juzgados y salas de todo el estado. Las listas penales no publican nombres, solo el número.` },
  { m: jalisco, km: 296, inicial: 'JAL-C01', abierto: 'Jalisco · Guadalajara · Civiles', edictos: 'Periódico Oficial "El Estado de Jalisco"',
    fuente: `Fuente oficial: ${enlace('https://cjj.gob.mx/bulletin', 'Consejo de la Judicatura del Estado de Jalisco (Ciudad Judicial)')}: Guadalajara, resto del estado y penal oral. Los juzgados laborales no se incluyen (el sitio pide usuario y contraseña).` },
  { m: michoacan }, // datos de pantalla en michoacan.js (META)
  { m: morelos }, // datos de pantalla en morelos.js (META)
  { m: nayarit }, // datos de pantalla en nayarit.js (META)
  { m: tlaxcala }, // datos de pantalla en tlaxcala.js (META)
  { m: durango }, // datos de pantalla en durango.js (META)
  { m: colima }, // datos de pantalla en colima.js (META)
  { m: puebla }, // datos de pantalla en puebla.js (META)
  { m: veracruz }, // datos de pantalla en veracruz.js (META)
  { m: guerrero }, // datos de pantalla en guerrero.js (META)
  { m: chihuahua }, // datos de pantalla en chihuahua.js (META)
  { m: bcs }, // datos de pantalla en bcs.js (META)
  { m: campeche }, // datos de pantalla en campeche.js (META)
  { m: yucatan }, // datos de pantalla en yucatan.js (META)
  { m: sonora }, // datos de pantalla en sonora.js (META)
].map((x) => ({ ...x, ...(x.m.META || {}) }));

export const MODULOS = EXTRA.map((x) => x.m);
export const fuenteDe = (codigo) => MODULOS.find((F) => F.es(codigo));
export const estadoDeCodigo = (codigo) => fuenteDe(String(codigo || ''))?.ESTADO || 'SLP';
export const prefijos = () => MODULOS.flatMap((F) => Object.values(F.GRUPOS).map((g) => g.prefijo));
// Códigos válidos: SLP (sin guion) o prefijo de un estado registrado + clave del juzgado
export const codigoValido = (c) => typeof c === 'string' && /^[A-Z0-9_-]{1,28}$/.test(c) &&
  (/^[A-Z0-9]{1,6}$/.test(c) || prefijos().some((p) => c.startsWith(p) && /^[A-Z0-9_]{1,22}$/.test(c.slice(p.length))));
export const urlLista = (codigo, fecha, pdfUrlSlp) => { const F = fuenteDe(codigo); return F ? (F.urlLista ? F.urlLista(codigo, fecha) : F.PAGINA) : pdfUrlSlp(codigo, fecha); };
export const nombreDe = (clave) => (clave === 'SLP' ? SLP.nombre_largo : (EXTRA.find((x) => x.m.ESTADO === clave)?.m.ESTADO || clave));

// Elecciones de Antecedentes y PDF: cada estado, "ambos" (SLP + Jalisco, de reportes viejos) y "todos"
export const ESTADOS_ANT = {
  SLP: ['SLP'],
  ...Object.fromEntries(EXTRA.map((x) => [x.m.ESTADO, [x.m.ESTADO]])),
  ambos: ['SLP', 'Jalisco'],
  todos: ['SLP', ...EXTRA.map((x) => x.m.ESTADO)],
};

// Lo que necesita la página (chips, selector de Antecedentes, textos de fuente)
export function infoPublica() {
  return [
    { clave: 'SLP', nombre: SLP.nombre_largo, titulo: SLP.titulo, inicial: SLP.inicial, abierto: SLP.abierto, fuente: SLP.fuente,
      origen: `del Poder Judicial del Estado de ${SLP.nombre_largo}`, edictos: SLP.edictos, prefijos: [] },
    ...EXTRA.map((x) => ({ clave: x.m.ESTADO, nombre: x.m.ESTADO, titulo: `${x.m.ESTADO} · Listas de acuerdos`, inicial: x.inicial,
      abierto: x.abierto, fuente: x.fuente, origen: `del Poder Judicial del Estado de ${x.m.ESTADO}`, edictos: x.edictos,
      prefijos: Object.values(x.m.GRUPOS).map((g) => g.prefijo), km: x.km })),
  ];
}
