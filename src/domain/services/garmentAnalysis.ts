import {
  esCategoriaDeRopa,
  GARMENT_CATEGORIES,
  GARMENT_CUTS,
  isCalzadoTipo,
  isEstampado,
  isMaterial,
  isSubtipoDe,
  isZonaDeColor,
  MAX_SECONDARY_COLORS,
  SUBTIPO_LABELS,
  type CalzadoTipo,
  type ColorSecundario,
  type DetalleDePrenda,
  type Estampado,
  type GarmentCategory,
  type Material,
  type Subtipo,
  type ZonaDeColor,
} from '../entities/Garment';
import { isFormalidad, type Formalidad } from '../entities/Formality';
import { normalizeSeasons, SEASONS, type Season } from '../entities/Season';
import type { GarmentTypeDetection, SleeveLength } from './CategoryDetector';
import { climaPorTela, isGrosor, type Grosor } from './climaPorTela';
import { colorNamed, type GarmentColor } from './garmentColors';
import { recortarPorPalabra } from './modeloDeCalzado';
import { enPalabras } from './nombreCoincide';
import { concordanciaDe, sumarColor } from './nombreDePrenda';
import type { Punta } from './orientacion';

/** Lo que el modelo de IA tiene que devolver al mirar la foto (los nombres coinciden con el esquema JSON que se le pide). */
export interface GarmentAnalysis {
  esPrenda: boolean; // false si la foto no muestra una prenda que la app maneje (un vestido, una cartera, nada)
  tipo: string; // "Remera", "Crop top", "Jean", "Pollera", "Zapatillas"…
  categoria: GarmentCategory;
  manga: SleeveLength | 'no_aplica';
  temporadas: Season[]; // vacía en "arriba" y "top": ahí decide climaPorTela
  presentacion: 'sin_cuerpo' | 'puesta' | 'no_aplica'; // solo "arriba" y "top": extendida, colgada o sola, o puesta en alguien
  proporcion_torso: number; // sin cuerpo: largo dividido por ancho, sin las mangas; 0 = no aplica
  ruedo: 'recto' | 'no_recto' | 'no_aplica'; // sin cuerpo: cómo termina abajo
  corte: string; // uno de GARMENT_CUTS[categoria], o "no_aplica" para calzado
  calzado_tipo: CalzadoTipo | 'no_aplica'; // solo calzado: "no_aplica" para el resto
  es_deportiva: boolean; // camiseta de fútbol con mangas, short de fútbol o botines
  es_clasica: boolean; // camisa, chomba, sweater fino, blazer, pantalón sastrero, mocasines
  estampado: Estampado; // liso, logo chico o estampa grande
  formalidad: Formalidad; // clasico, casual o deportivo
  color_dominante: string; // uno de los nombres de GARMENT_COLORS
  colores_secundarios: { color: string; zona: ZonaDeColor }[]; // `color`, de GARMENT_COLORS; vacío si la prenda es lisa
  material: Material | 'no_se_ve'; // de qué tela es
  grosor: Grosor | 'no_se_ve' | 'no_aplica'; // solo "arriba" y "top": qué tan gruesa se ve la tela
  subtipo: Subtipo | 'no_se_ve'; // uno de GARMENT_SUBTIPOS[categoria]
  punta_x: number; // solo calzado: dónde está la punta en el ancho de la foto, de 0 (borde izquierdo) a 1000 (borde derecho)
  talon_x: number; // lo mismo, del talón
  punta: Punta | 'no_se_sabe' | 'no_aplica'; // hacia qué lado de la foto apunta; "no_aplica" si no es calzado
  marca: string; // solo calzado: "Nike"; vacía si no se reconoce o no es calzado
  linea: string; // solo calzado: "SB Dunk Low"; vacía si se reconoce la marca pero no la línea
  modelo_seguro: boolean; // si de verdad se ve que es esa línea
}

const isSleeve = (value: unknown): value is SleeveLength => value === 'larga' || value === 'corta' || value === 'sin_mangas';

/**
 * Si el tipo contiene alguna de estas palabras, la prenda nunca es deportiva, aunque el modelo diga lo contrario.
 * Para ampliar la lista, agregá la palabra acá: se compara sin distinguir mayúsculas ni tildes.
 */
const NEVER_SPORTY_WORDS = ['musculosa', 'tank', 'sin mangas', 'nba', 'básquet', 'basquet', 'basket', 'jersey de basket'];

const withoutAccents = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Si el tipo contiene alguna de estas palabras, o el corte es uno de estos, la prenda nunca es clásica. */
const NEVER_CLASSIC_WORDS = ['buzo', 'hoodie', 'jogger', 'zapatilla', 'camiseta', 'musculosa'];
const NEVER_CLASSIC_CUTS = ['oversize', 'baggy'];

function containsAnyWord(type: string, words: readonly string[]): boolean {
  const wanted = withoutAccents(type);
  return words.some((word) => wanted.includes(withoutAccents(word)));
}

/** Los neutros de un calzado, por nombre. No sirve `isNeutral`: por saturación, el verde oliva le parece un gris. */
const NEUTRAL_SHOE_COLORS = ['Negro', 'Gris oscuro', 'Gris', 'Gris claro', 'Blanco', 'Crudo', 'Beige', 'Camel', 'Marrón'];

/**
 * Un calzado con "logo" es de colores neutros. Si el modelo dice "logo" pero el color que más ocupa es fuerte y hay
 * otro más, es "grafico": así la misma zapatilla multicolor no da un valor distinto en cada análisis.
 */
function settleShoeEstampado(estampado: Estampado | null, dominant: GarmentColor | null, secondary: readonly GarmentColor[]): Estampado | null {
  const multicolor = dominant !== null && !NEUTRAL_SHOE_COLORS.includes(dominant.name) && secondary.length > 0;
  return estampado === 'logo' && multicolor ? 'grafico' : estampado;
}

/**
 * Con la prenda extendida no se ve si deja la cintura al aire: se mira el largo del torso dividido por el ancho. Hasta el primer
 * límite, y con el ruedo recto, es "cropped"; pasado el segundo, no; en el medio se le pregunta a la persona. El prompt los toma de acá.
 * De referencia, en tablas de talles: una cropped da de 0,92 a 1,06 y una remera común, de 1,29 (XL) a 1,45 (M).
 */
export const CROPPED_HASTA = 1.1;
export const CROPPED_EN_DUDA_HASTA = 1.25;
/** Fuera de esto (el 0 de "no aplica", un largo en centímetros) no es la proporción de un torso. */
const PROPORCION_CREIBLE = { min: 0.5, max: 2.5 };

/** El corte definitivo, según el largo de una prenda sin cuerpo. Con cuerpo, sin el dato o en otra categoría, vale el que dijo el modelo. */
function settleCropped(
  { presentacion, proporcion_torso: proporcion, ruedo }: Partial<Record<keyof GarmentAnalysis, unknown>>,
  category: GarmentCategory,
  cut: string | null,
): Pick<GarmentTypeDetection, 'cut' | 'croppedEnDuda'> {
  const seMide = (category === 'arriba' || category === 'top') && presentacion === 'sin_cuerpo';
  if (!seMide || typeof proporcion !== 'number' || !(proporcion >= PROPORCION_CREIBLE.min && proporcion <= PROPORCION_CREIBLE.max)) {
    return { cut, croppedEnDuda: false };
  }
  if (proporcion <= CROPPED_HASTA) return { cut: ruedo === 'recto' ? 'cropped' : cut, croppedEnDuda: false };
  return { cut: cut === 'cropped' ? null : cut, croppedEnDuda: proporcion <= CROPPED_EN_DUDA_HASTA };
}

/**
 * Cuánto tienen que separarse la punta y el talón en el ancho de la foto (de 0 a 1000) para creerle el lado a la IA. De costado, el
 * largo del calzado cruza buena parte de la foto; de frente o de arriba, los dos quedan casi en la misma vertical. Un quinto del ancho
 * deja afuera también a un par con las puntas apenas abiertas: espejar mal es peor que no espejar.
 */
export const PUNTA_SEPARACION_MINIMA = 200;

const esPosicionEnLaFoto = (valor: unknown): valor is number => typeof valor === 'number' && valor >= 0 && valor <= 1000;

/**
 * Hacia qué lado de la foto apunta un calzado. Los modelos confunden izquierda y derecha: vale solo si lo que dijo coincide con lo que
 * midió y la diferencia es clara. Ante cualquier duda, null. Quien la llama ya sabe que es calzado.
 */
export function parsePunta(raw: unknown): Punta | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { punta_x: puntaX, talon_x: talonX, punta } = raw as Partial<Record<keyof GarmentAnalysis, unknown>>;
  if (!esPosicionEnLaFoto(puntaX) || !esPosicionEnLaFoto(talonX) || Math.abs(puntaX - talonX) < PUNTA_SEPARACION_MINIMA) return null;
  const medida: Punta = puntaX < talonX ? 'izquierda' : 'derecha';
  return punta === medida ? medida : null;
}

/** Lo que puede tener el nombre de un modelo: "Dr. Martens 1460", "Air Force 1 '07". "Dunk Low / Blazer" no es un nombre: es una duda. */
const NOMBRE_DE_MODELO = /^[\p{L}\p{N}][\p{L}\p{N} .&'’-]*$/u;
/** Lo que contesta la IA cuando no sabe, en vez de dejarlo vacío. */
const SIN_MODELO = /^(?:no\b.*|sin\b.*|na|desconocid[oa]|ningun[oa]|generic[oa]|unknown|none|null|otr[oa]s?)$/;
/** O cuando repite qué es. */
const SOLO_DICE_QUE_ES = /^(?:zapatillas?|zapatos?|botas?|botitas?|borcegos?|sandalias?|ojotas?|sneakers?)$/;

const parteDelModelo = (valor: unknown): string | null => {
  const texto = typeof valor === 'string' ? valor.replace(/[\s_]+/g, ' ').trim() : ''; // "NMD_R1"
  const simple = withoutAccents(texto);
  return NOMBRE_DE_MODELO.test(texto) && !SIN_MODELO.test(simple) && !SOLO_DICE_QUE_ES.test(simple) ? texto : null;
};

/**
 * La marca y la línea de un calzado ("Nike SB Dunk Low"), solo si la IA está segura. La marca sola no es un modelo. Ante cualquier cosa
 * rara, null: la prenda se llama por lo que es. Quien la llama ya sabe que es calzado.
 */
export function parseModelo(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { marca: marcaVista, linea: lineaVista, modelo_seguro: seguro } = raw as Partial<Record<keyof GarmentAnalysis, unknown>>;
  const marca = parteDelModelo(marcaVista);
  const linea = parteDelModelo(lineaVista);
  if (seguro !== true || marca === null || linea === null) return null;
  // A veces la línea repite la marca o una parte: "Nike" + "Nike SB Dunk Low", "Nike SB" + "SB Dunk Low", "Jordan" + "Air Jordan 1".
  const deLaLinea = enPalabras(linea);
  const loQueFalta = marca.split(' ').filter((parte) => !enPalabras(parte).every((palabra) => deLaLinea.includes(palabra)));
  const modelo = recortarPorPalabra([...loQueFalta, linea].join(' '));
  const deLaMarca = enPalabras(marca);
  return enPalabras(modelo).some((palabra) => !deLaMarca.includes(palabra)) ? modelo : null;
}

/** Los colores secundarios que vio el modelo: { color, zona }, o solo el nombre. Sin una zona de la lista, el color queda sin ella. */
function parseColoresSecundarios(raw: unknown, dominant: GarmentColor | null): ColorSecundario[] {
  const colores: ColorSecundario[] = [];
  for (const item of Array.isArray(raw) ? (raw as unknown[]) : []) {
    const { color: name, zona } = (typeof item === 'object' && item !== null ? item : { color: item }) as { color?: unknown; zona?: unknown };
    const color = colorNamed(name);
    if (!color || color.hex === dominant?.hex || colores.some(({ hex }) => hex === color.hex)) continue;
    colores.push(isZonaDeColor(zona) ? { ...color, zona } : color);
    if (colores.length === MAX_SECONDARY_COLORS) break;
  }
  return colores;
}

/** La zona de cada color que se preguntó, por nombre. Lo que no se distingue ("no_se_ve"), es inventado o no se preguntó, no está. */
export function parseZonasDeColor(raw: unknown, preguntados: readonly string[]): Map<string, ZonaDeColor> {
  const zonas = new Map<string, ZonaDeColor>();
  const lista = typeof raw === 'object' && raw !== null ? (raw as { zonas?: unknown }).zonas : null;
  for (const item of Array.isArray(lista) ? (lista as unknown[]) : []) {
    if (typeof item !== 'object' || item === null) continue;
    const { color, zona } = item as { color?: unknown; zona?: unknown };
    if (typeof color === 'string' && preguntados.includes(color) && !zonas.has(color) && isZonaDeColor(zona)) zonas.set(color, zona);
  }
  return zonas;
}

/** "Gorra verde", "Medias blancas". */
function nombreDeAccesorio(subtipo: Subtipo, color: GarmentColor | null): string {
  const nombre = SUBTIPO_LABELS[subtipo];
  return color ? sumarColor(nombre, color.name, concordanciaDe(nombre, null)) : nombre;
}

const isCategory = (value: unknown): value is GarmentCategory =>
  typeof value === 'string' && (GARMENT_CATEGORIES as readonly string[]).includes(value);

/** La tela y el subtipo que vio el modelo. Lo que no se distingue ("no_se_ve"), no vino, es inventado o es de otra categoría, no está. */
export function parseDetalleDePrenda(raw: unknown, category: GarmentCategory): DetalleDePrenda {
  if (typeof raw !== 'object' || raw === null) return {};
  const { subtipo, material } = raw as Partial<Record<keyof GarmentAnalysis, unknown>>;
  return { ...(isSubtipoDe(category, subtipo) ? { subtipo } : {}), ...(esCategoriaDeRopa(category) && isMaterial(material) ? { material } : {}) };
}

/**
 * Revisa la respuesta del modelo (puede venir incompleta o con valores inventados) y la convierte en una detección.
 * Devuelve null si no es una prenda que la app maneje: la persona elige a mano.
 * En "arriba" y "top" las épocas las decide climaPorTela y las del modelo se ignoran: así no cambian de una foto a otra. Sin la manga, null.
 * Un corte que no corresponde a la categoría (por ejemplo "baggy" en una remera) se descarta.
 * En una prenda de arriba sin cuerpo, si es "cropped" lo decide la proporción del torso (settleCropped).
 * Los colores que no están en la lista se descartan; los secundarios no repiten el dominante.
 * El tipo de calzado solo vale en calzado y si es uno de CALZADO_TIPOS; si falta o no corresponde, queda null.
 * Un accesorio es de todo el año, no tiene tela y se nombra con su color: "Gorra verde".
 * Hacia dónde apunta también vale solo en calzado, y si la IA no se contradice (parsePunta). El modelo, solo en calzado y si está segura.
 */
export function parseGarmentAnalysis(raw: unknown): GarmentTypeDetection | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const data = raw as Partial<Record<keyof GarmentAnalysis, unknown>>;
  if (data.esPrenda !== true || !isCategory(data.categoria)) return null;

  const type = typeof data.tipo === 'string' ? data.tipo.trim().slice(0, 40) : '';
  if (type === '') return null;

  const category = data.categoria;
  const hasSleeves = category === 'arriba' || category === 'top';
  const sleeve = hasSleeves && isSleeve(data.manga) ? data.manga : null;
  const esAccesorio = !esCategoriaDeRopa(category);
  const fromModel = esAccesorio ? [...SEASONS] : normalizeSeasons(Array.isArray(data.temporadas) ? data.temporadas : []);
  const fromModelCut = typeof data.corte === 'string' && GARMENT_CUTS[category].includes(data.corte) ? data.corte : null;
  const { cut, croppedEnDuda } = settleCropped(data, category, fromModelCut);
  const calzadoTipo = category === 'calzado' && isCalzadoTipo(data.calzado_tipo) ? data.calzado_tipo : null;
  const sporty = !esAccesorio && data.es_deportiva === true && !containsAnyWord(type, NEVER_SPORTY_WORDS); // si el modelo no lo dice, se asume que no es deportiva
  // Se mira el corte que dijo el modelo y no `cut`: un "baggy" descartado por no corresponder a la categoría igual delata la prenda.
  const classic =
    data.es_clasica === true &&
    !(typeof data.corte === 'string' && NEVER_CLASSIC_CUTS.includes(data.corte)) &&
    !containsAnyWord(type, NEVER_CLASSIC_WORDS);
  const dominantColor = colorNamed(data.color_dominante);
  const secondaryColors = parseColoresSecundarios(data.colores_secundarios, dominantColor);
  // Un estampado fuera de la lista (o que no vino) queda en null: la prenda es neutra para los referentes.
  const fromModelEstampado = isEstampado(data.estampado) ? data.estampado : null;
  const estampado = category === 'calzado' ? settleShoeEstampado(fromModelEstampado, dominantColor, secondaryColors) : fromModelEstampado;
  const formalidad = isFormalidad(data.formalidad) ? data.formalidad : null; // lo mismo con la formalidad
  const { subtipo = null, material = null } = parseDetalleDePrenda(data, category);
  const grosor = hasSleeves && isGrosor(data.grosor) ? data.grosor : null;
  const climaDeArriba = sleeve ? climaPorTela({ material, grosor, manga: sleeve }) : null;
  const seasons = hasSleeves ? climaDeArriba : fromModel.length > 0 ? fromModel : null;
  return {
    type: esAccesorio && subtipo ? nombreDeAccesorio(subtipo, dominantColor) : type,
    category,
    sleeve,
    grosor,
    seasons,
    cut,
    croppedEnDuda,
    calzadoTipo,
    sporty,
    classic,
    estampado,
    formalidad,
    subtipo,
    material,
    dominantColor,
    secondaryColors,
    modelo: category === 'calzado' ? parseModelo(data) : null,
    punta: category === 'calzado' ? parsePunta(data) : null,
  };
}
