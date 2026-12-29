import { CLAVES_POR_FICHA, CONFIANZAS, type FichaEstilo, type ResultadoFicha } from '../entities/FichaEstilo';
import { FORMALIDADES, FORMALITY_OF, type Formalidad } from '../entities/Formality';
import { CATEGORY_ZONE, GARMENT_CATEGORIES, GARMENT_CUTS } from '../entities/Garment';
import { ESTILOS_REFERENTE, TOLERANCIAS_GRAFICAS, type ClaveDeEstilo, type PrendaClave } from '../entities/Referente';
import { colorNamed } from './garmentColors';
import { STYLE_REFERENCES } from './styleCatalog';

/** Lo que la IA tiene que devolver sobre un referente (los nombres coinciden con el esquema JSON que se le pide). */
export interface AnalisisReferente {
  confianza: string; // una de CONFIANZAS
  estilo: string | null; // uno de ESTILOS_REFERENTE
  etiquetas: string[]; // de ETIQUETAS_REFERENTE
  resumen: string;
  claves: ClaveDeEstilo[];
  paleta: string[]; // nombres de GARMENT_COLORS
  prendas: { nombre: string; categoria: string; color: string; corte: string }[]; // corte: "no_aplica" en calzado
  formalidad: string | null; // la que predomina
  formalidad_min: string | null; // el extremo más formal
  formalidad_max: string | null; // el extremo más deportivo
  estampas: string | null; // una de TOLERANCIAS_GRAFICAS
}

/** Las etiquetas que puede llevar una ficha: los estilos de los referentes y los del catálogo de Outfits. */
export const ETIQUETAS_REFERENTE: readonly string[] = [
  ...new Set<string>([...ESTILOS_REFERENTE, ...STYLE_REFERENCES.map((style) => style.name)]),
];

export const MAX_ETIQUETAS_FICHA = 3;
export const MAX_COLORES_FICHA = 4;
export const MAX_PRENDAS_FICHA = 8;

/**
 * Lo mínimo para que una ficha sirva, además del estilo, el resumen y las CLAVES_POR_FICHA claves: con menos colores no
 * hay paleta, y con menos prendas el "Tenés N de M" no dice nada. Tiene que haber al menos una prenda de torso y una de
 * piernas (son las que dibuja la ilustración); el calzado se pide en el prompt, pero si falta no se tira la ficha.
 */
export const MIN_COLORES_FICHA = 2;
export const MIN_PRENDAS_FICHA = 4;

// Topes de largo, en caracteres: un poco más de lo que se pide en el prompt, para cortar solo si la IA se va de largo.
export const MAX_LARGO_RESUMEN = 120;
export const MAX_LARGO_TITULO = 40;
export const MAX_LARGO_DESCRIPCION = 60;
export const MAX_LARGO_PRENDA = 40;

/**
 * Deja un texto ajeno en una sola línea de texto común: sin HTML, markdown, direcciones web ni caracteres invisibles.
 * Si se pasa del largo, corta en una palabra entera. Lo que no es texto queda en ''.
 */
export function limpiarTextoFicha(value: unknown, maxLargo: number): string {
  if (typeof value !== 'string') return '';
  const limpio = value
    .slice(0, maxLargo * 10) // de sobra para lo que se va a usar
    .normalize('NFC')
    .replace(/\p{Cf}/gu, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // [texto](link) → texto
    .replace(/<[^>]*>/g, ' ')
    .replace(/(?:https?:\/\/|www\.)[^\s)]+/gi, ' ')
    .replace(/[<>＜＞*_`#~|]/g, ' ')
    .replace(/\(\s*\)/g, ' ')
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .replace(/ ([.,;:])/g, '$1')
    .trim();
  if (limpio.length <= maxLargo) return limpio;
  const cortado = limpio.slice(0, maxLargo - 1);
  const ultimoEspacio = cortado.lastIndexOf(' ');
  return `${cortado.slice(0, ultimoEspacio > 0 ? ultimoEspacio : undefined).replace(/[.,;:]$/, '')}…`;
}

const claveDeComparacion = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
    .toLowerCase();

/** El valor de la lista que coincide (sin importar mayúsculas ni tildes), tal como está escrito en la lista; si no, null. */
function valorDeListaFicha<T extends string>(value: unknown, lista: readonly T[]): T | null {
  if (typeof value !== 'string') return null;
  const buscado = claveDeComparacion(value);
  return lista.find((item) => claveDeComparacion(item) === buscado) ?? null;
}

const listaDeFicha = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const camposDeFicha = <T>(value: unknown): Partial<Record<keyof T, unknown>> => (typeof value === 'object' && value !== null ? value : {});

function etiquetasDeFicha(value: unknown, estilo: string): string[] {
  const validas = listaDeFicha(value).flatMap((item) => valorDeListaFicha(item, ETIQUETAS_REFERENTE) ?? []);
  return [...new Set([estilo, ...validas])].slice(0, MAX_ETIQUETAS_FICHA);
}

function clavesDeFicha(value: unknown): ClaveDeEstilo[] {
  const claves: ClaveDeEstilo[] = [];
  for (const item of listaDeFicha(value)) {
    const campos = camposDeFicha<ClaveDeEstilo>(item);
    const titulo = limpiarTextoFicha(campos.titulo, MAX_LARGO_TITULO);
    const descripcion = limpiarTextoFicha(campos.descripcion, MAX_LARGO_DESCRIPCION);
    const repetida = claves.some((clave) => claveDeComparacion(clave.titulo) === claveDeComparacion(titulo));
    if (titulo !== '' && descripcion !== '' && !repetida) claves.push({ titulo, descripcion });
  }
  return claves.slice(0, CLAVES_POR_FICHA);
}

function prendasDeFicha(value: unknown): PrendaClave[] {
  const prendas: PrendaClave[] = [];
  for (const item of listaDeFicha(value)) {
    const campos = camposDeFicha<AnalisisReferente['prendas'][number]>(item);
    const nombre = limpiarTextoFicha(campos.nombre, MAX_LARGO_PRENDA);
    const categoria = valorDeListaFicha(campos.categoria, GARMENT_CATEGORIES);
    const color = colorNamed(campos.color);
    const repetida = prendas.some((prenda) => claveDeComparacion(prenda.nombre) === claveDeComparacion(nombre));
    if (nombre === '' || !categoria || !color || repetida) continue;
    const corte = valorDeListaFicha(campos.corte, GARMENT_CUTS[categoria]);
    prendas.push({ nombre, categoria, colorHex: color.hex, ...(corte ? { corte } : {}) });
  }
  return prendas.slice(0, MAX_PRENDAS_FICHA);
}

/** De lo más formal a lo más deportivo, y siempre con la que predomina adentro. Si falta un extremo, no hay rango. */
function rangoDeFicha(min: Formalidad | null, max: Formalidad | null, predomina: Formalidad | null): readonly [Formalidad, Formalidad] | null {
  if (!min || !max) return null;
  const niveles = [min, max, ...(predomina ? [predomina] : [])].sort((a, b) => FORMALITY_OF[a] - FORMALITY_OF[b]);
  return [niveles[0], niveles[niveles.length - 1]];
}

/**
 * Revisa la respuesta de la IA (puede venir incompleta o con valores inventados) y la convierte en una ficha.
 * Primero la confianza: si es baja, no vino o no es de la lista, no se mira nada más. Después, cada valor que no está en
 * las listas del dominio se descarta; si con lo que queda no se llega a los mínimos (ver MIN_PRENDAS_FICHA), es inválida.
 */
export function parseFichaEstilo(raw: unknown): ResultadoFicha {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { tipo: 'invalida' };
  const data = camposDeFicha<AnalisisReferente>(raw);

  const confianza = valorDeListaFicha(data.confianza, CONFIANZAS);
  if (!confianza || confianza === 'baja') return { tipo: 'sin-informacion' };

  const estilo = valorDeListaFicha(data.estilo, ESTILOS_REFERENTE);
  const resumen = limpiarTextoFicha(data.resumen, MAX_LARGO_RESUMEN);
  const claves = clavesDeFicha(data.claves);
  const paleta = [...new Set(listaDeFicha(data.paleta).flatMap((name) => colorNamed(name)?.hex ?? []))].slice(0, MAX_COLORES_FICHA);
  const prendasClave = prendasDeFicha(data.prendas);
  const zonas = prendasClave.map((prenda) => CATEGORY_ZONE[prenda.categoria]);

  const alcanza =
    resumen !== '' &&
    claves.length === CLAVES_POR_FICHA &&
    paleta.length >= MIN_COLORES_FICHA &&
    prendasClave.length >= MIN_PRENDAS_FICHA &&
    zonas.includes('torso') &&
    zonas.includes('piernas');
  if (!estilo || !alcanza) return { tipo: 'invalida' };

  // Sin estos datos el referente es neutro: no filtra por formalidad ni por estampado (ver referenteFit).
  const formality = valorDeListaFicha(data.formalidad, FORMALIDADES);
  const formalityRange = rangoDeFicha(valorDeListaFicha(data.formalidad_min, FORMALIDADES), valorDeListaFicha(data.formalidad_max, FORMALIDADES), formality);
  const graphics = valorDeListaFicha(data.estampas, TOLERANCIAS_GRAFICAS);

  const ficha: FichaEstilo = {
    confianza,
    estilo,
    etiquetas: etiquetasDeFicha(data.etiquetas, estilo),
    resumen,
    claves,
    paleta,
    prendasClave,
    cortes: [...new Set(prendasClave.flatMap((prenda) => prenda.corte ?? []))],
    ...(formality ? { formality } : {}),
    ...(formalityRange ? { formalityRange } : {}),
    ...(graphics ? { graphics } : {}),
  };
  return { tipo: 'ficha', ficha };
}
