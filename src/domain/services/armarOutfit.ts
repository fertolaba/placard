import { CATEGORY_ZONE, type BodyZone, type Garment } from '../entities/Garment';
import type { Sex } from '../entities/Sex';
import { choca, describeLook, isCoherent, looksFor, rateOutfit, type OutfitRating } from '../usecases/SuggestOutfits';
import { categoriesFor } from './garmentCatalog';
import { evaluateOutfitCoherence } from './outfitCoherence';
import { colorIdea } from './outfitExplanation';
import { NO_PREFERENCES, outfitKey, type OutfitPreferences } from './outfitPreferences';

/** "Armá tu outfit": lo que se ve en las tres filas del lienzo. */
export interface Combinacion {
  arriba: Garment;
  abajo: Garment;
  calzado: Garment | null; // null = "Sin calzado"
}

export type Fila = keyof Combinacion;
export const FILAS: readonly Fila[] = ['arriba', 'abajo', 'calzado'];

/** Lo que se puede elegir en cada fila. En calzado siempre está null ("Sin calzado"), al final. */
export interface FilasDeRopa {
  arriba: readonly Garment[];
  abajo: readonly Garment[];
  calzado: readonly (Garment | null)[];
}

/** Lo que la app dice de una combinación. */
export interface LecturaDeCombinacion {
  titulo: string; // el mismo que le daría el mazo: "Rojo de arriba a abajo", "Base neutra"
  detalle: string; // una línea que lo explica; nunca dice que no combina
  aviso: string | null; // si choca con las reglas, corto y amable; null si no choca
}

export interface PedidoDeMezcla {
  filas: FilasDeRopa;
  actual: Combinacion;
  fijas: ReadonlySet<Fila>;
  ultimas: readonly string[]; // claveDeCombinacion de las que ya se vieron, de la más vieja a la más nueva
  preferencias?: OutfitPreferences;
  random?: () => number;
}

/** Las prendas de cada fila, en el orden en que vienen. Solo las categorías del perfil: con uno masculino no hay tops ni polleras. */
export function filasDeRopa(garments: readonly Garment[], sex: Sex | null): FilasDeRopa {
  const categorias = categoriesFor(sex);
  const enZona = (zona: BodyZone) => garments.filter(({ category }) => CATEGORY_ZONE[category] === zona && categorias.includes(category));
  return { arriba: enZona('torso'), abajo: enZona('piernas'), calzado: [...enZona('pies'), null] };
}

/** Un outfit como lo muestra el lienzo. null = le falta la de arriba o la de abajo. */
export function combinacionDeOutfit(garments: readonly Garment[]): Combinacion | null {
  const enZona = (zona: BodyZone) => garments.find(({ category }) => CATEGORY_ZONE[category] === zona) ?? null;
  const [arriba, abajo] = [enZona('torso'), enZona('piernas')];
  return arriba && abajo && { arriba, abajo, calzado: enZona('pies') };
}

/** La misma clave que usan los descartes del mazo y Guardados. */
export function claveDeCombinacion({ arriba, abajo, calzado }: Combinacion): string {
  return outfitKey([arriba, abajo, ...(calzado ? [calzado] : [])].map(({ id }) => id));
}

const IGUAL_VA = 'Si te gusta, va igual.';

/** Por qué choca, dicho con amabilidad: null si el mazo la podría proponer. */
function avisoDe({ arriba, abajo, calzado }: Combinacion, rating: OutfitRating): string | null {
  if (!choca(rating)) return null;
  const { palette, coherence } = rating;
  if (palette.discard) return `${palette.groups.length > 2 ? 'Muchos colores juntos' : 'Dos colores fuertes'}. ${IGUAL_VA}`;
  if (calzado && isCoherent(evaluateOutfitCoherence(arriba, abajo))) return `Ese calzado va por otro lado. ${IGUAL_VA}`;
  return `${coherence.hardConflict ? 'Son dos estilos distintos' : 'Son cortes muy distintos'}. ${IGUAL_VA}`;
}

/** Lo que se lee debajo del lienzo: el título que le daría el mazo, una línea que lo explica y, si choca, un aviso. */
export function leerCombinacion(combinacion: Combinacion): LecturaDeCombinacion {
  const { arriba, abajo, calzado } = combinacion;
  const rating = rateOutfit(arriba, abajo, calzado);
  return {
    titulo: describeLook(rating.garments, rating.palette).title,
    // Con colores que chocan no se puede hablar de equilibrio.
    detalle: rating.palette.discard ? 'Colores que se hacen notar' : colorIdea(rating.garments),
    aviso: avisoDe(combinacion, rating),
  };
}

/** Cuántas de las últimas no se repiten, además de la que se está viendo. */
export const SIN_REPETIR = 5;
/** Con estas ideas válidas y nuevas alcanza para elegir: no se buscan más. */
const SUFICIENTES = 24;
/** Las que aporta como máximo un mismo arriba + abajo, si hay pares de sobra. */
const POR_PAR = 2;
/** Lo máximo que se prueba en un toque: con muchas prendas que no van entre sí, no se recorren todas. */
const MAX_PRUEBAS = 3000;

/** Los números de 0 a `total` - 1, al azar y sin repetir. De a uno: no arma la lista, que puede ser de cientos de miles. */
function* alAzar(total: number, random: () => number): Generator<number> {
  const movidos = new Map<number, number>();
  for (let quedan = total; quedan > 0; quedan--) {
    const lugar = Math.min(quedan - 1, Math.floor(random() * quedan));
    yield movidos.get(lugar) ?? lugar;
    movidos.set(lugar, movidos.get(quedan - 1) ?? quedan - 1);
  }
}

function* mezclados<T>(items: readonly T[], random: () => number): Generator<T> {
  for (const lugar of alAzar(items.length, random)) yield items[lugar];
}

/** Todos los arriba + abajo, al azar. */
function* pares(arribas: readonly Garment[], abajos: readonly Garment[], random: () => number): Generator<[Garment, Garment]> {
  for (const numero of alAzar(arribas.length * abajos.length, random)) {
    yield [arribas[Math.floor(numero / abajos.length)], abajos[numero % abajos.length]];
  }
}

/** Una que ya se vio, y hace cuánto: el número más chico es la más vieja. */
interface YaVista {
  combinacion: Combinacion;
  lugar: number;
}
const masVieja = (vistas: readonly YaVista[]): Combinacion | null =>
  vistas.reduce<YaVista | null>((vieja, vista) => (vieja && vieja.lugar <= vista.lugar ? vieja : vista), null)?.combinacion ?? null;

/**
 * Lo que propone "Mezclar" para las filas libres; las de `fijas` no cambian nunca. En este orden:
 *
 * 1. Una idea que el mazo propondría (ver looksFor) y que no sea la actual ni una de las últimas SIN_REPETIR. Al azar, pero tira a las mejores.
 * 2. Si no hay, cualquiera que tampoco sea de las últimas: antes con calzado que sin.
 * 3. Si ya se vieron todas, la que hace más que no se ve.
 *
 * null = no hay ninguna otra combinación posible con lo que está fijo.
 */
export function mezclar({ filas, actual, fijas, ultimas, preferencias = NO_PREFERENCES, random = Math.random }: PedidoDeMezcla): Combinacion | null {
  const arribas = fijas.has('arriba') ? [actual.arriba] : filas.arriba;
  const abajos = fijas.has('abajo') ? [actual.abajo] : filas.abajo;
  const calzados = (fijas.has('calzado') ? [actual.calzado] : filas.calzado).filter((calzado) => calzado !== null);
  const claveActual = claveDeCombinacion(actual);
  const recientes = ultimas.filter((clave) => clave !== claveActual).slice(-SIN_REPETIR);

  const nuevas: { combinacion: Combinacion; rank: number }[] = [];
  const vistas: YaVista[] = [];
  const porPar = Math.max(POR_PAR, Math.ceil(SUFICIENTES / Math.max(1, arribas.length * abajos.length)));
  let pruebas = 0;
  for (const [arriba, abajo] of pares(arribas, abajos, random)) {
    if (nuevas.length >= SUFICIENTES || pruebas >= MAX_PRUEBAS) break;
    let delPar = 0;
    for (const look of looksFor(arriba, abajo, mezclados(calzados, random), preferencias)) {
      pruebas++;
      if (!look) continue;
      const combinacion: Combinacion = { arriba, abajo, calzado: look.garments[2] ?? null };
      if (fijas.has('calzado') && combinacion.calzado !== actual.calzado) continue; // el calzado fijo no va con esta ropa
      const clave = claveDeCombinacion(combinacion);
      if (clave === claveActual) continue;
      const lugar = recientes.lastIndexOf(clave);
      if (lugar >= 0) {
        vistas.push({ combinacion, lugar });
        continue;
      }
      nuevas.push({ combinacion, rank: look.rank });
      if (++delPar >= porPar) break;
    }
  }
  if (nuevas.length > 0) {
    nuevas.sort((a, b) => b.rank - a.rank);
    // Al cuadrado, los primeros lugares salen más seguido.
    return nuevas[Math.min(nuevas.length - 1, Math.floor(random() ** 2 * nuevas.length))].combinacion;
  }

  const sinCalzado = fijas.has('calzado') ? actual.calzado === null : filas.calzado.includes(null);
  // Como mucho saltea la actual y las recientes: encuentra una nueva enseguida o ya las recorrió todas.
  for (const opciones of [calzados, sinCalzado ? [null] : []]) {
    const porRopa = opciones.length;
    for (const numero of alAzar(arribas.length * abajos.length * porRopa, random)) {
      const ropa = Math.floor(numero / porRopa);
      const combinacion: Combinacion = {
        arriba: arribas[Math.floor(ropa / abajos.length)],
        abajo: abajos[ropa % abajos.length],
        calzado: opciones[numero % porRopa],
      };
      const clave = claveDeCombinacion(combinacion);
      if (clave === claveActual) continue;
      const lugar = recientes.lastIndexOf(clave);
      if (lugar < 0) return combinacion;
      vistas.push({ combinacion, lugar });
    }
  }
  return masVieja(vistas);
}
