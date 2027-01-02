import { CATEGORY_ZONE, type Garment } from '../entities/Garment';
import { ciede2000 } from './ciede2000';
import { hexToRgb, rgbToLab } from './colorDetection';
import { hexToHsl } from './colorHarmony';
import { isNeutralIn } from './outfitPalette';
import { WADA_COLORES } from './wadaColores';

/**
 * Si los colores de un look se parecen a una combinación del diccionario de Sanzo Wada. Mira el color principal del arriba, el abajo y
 * el calzado, y complementa las reglas de la paleta: solo suma (ver colorMatch).
 */

/** Hasta qué distancia (CIEDE2000) un color se parece a uno de la combinación, y cuántos puntos suma. */
export const WADA_DE_TRES = { distancia: 12, puntos: 3 } as const;
/** Con una prenda neutra, las otras dos. Son solo dos colores: se pide que se parezcan más. */
export const WADA_DE_DOS = { distancia: 8, puntos: 2 } as const;

export interface CoincidenciaWada {
  numero: number; // el de la combinación en el diccionario, de 1 a 348
  colores: readonly string[]; // todos los de la combinación (2, 3 o 4)
  prendas: readonly Garment[]; // las que se parecen: las tres, o dos si la otra es neutra; de arriba a abajo
  puntos: number;
}

const ZONAS = ['torso', 'piernas', 'pies'] as const;
const LABS = WADA_COLORES.map(([hex]) => rgbToLab(...hexToRgb(hex)));

/** Los colores de cada combinación, en el orden del diccionario. */
const COMBINACIONES = new Map<number, string[]>();
for (const [hex, numeros] of WADA_COLORES) {
  for (const numero of numeros) COMBINACIONES.set(numero, [...(COMBINACIONES.get(numero) ?? []), hex]);
}

interface Cercano {
  color: number; // su lugar en WADA_COLORES
  distancia: number;
}

/** Los colores cercanos a uno, según la combinación en la que están. */
type PorCombinacion = ReadonlyMap<number, readonly Cercano[]>;
interface Cercanos {
  deTres: PorCombinacion; // en las combinaciones de 3 y de 4
  deDos: PorCombinacion; // en las de 2
}

/** Lo ya calculado para cada hex: un placard repite los mismos en miles de looks. */
const memoria = new Map<string, Cercanos>();

function cercanosDe(hex: string): Cercanos {
  const clave = hex.toUpperCase();
  const guardados = memoria.get(clave);
  if (guardados) return guardados;
  const deTres = new Map<number, Cercano[]>();
  const deDos = new Map<number, Cercano[]>();
  // Un hex inválido no se parece a nada.
  if (/^#?[0-9A-F]{6}$/.test(clave)) {
    const lab = rgbToLab(...hexToRgb(clave));
    WADA_COLORES.forEach(([, numeros], color) => {
      const distancia = ciede2000(lab, LABS[color]);
      for (const numero of numeros) {
        const [cercanos, maxima] = COMBINACIONES.get(numero)!.length === 2 ? [deDos, WADA_DE_DOS.distancia] : [deTres, WADA_DE_TRES.distancia];
        if (distancia <= maxima) cercanos.set(numero, [...(cercanos.get(numero) ?? []), { color, distancia }]);
      }
    });
  }
  const cercanos = { deTres, deDos };
  memoria.set(clave, cercanos);
  return cercanos;
}

/** La menor suma de distancias con un color distinto para cada prenda; Infinity si no alcanzan. */
function menorSuma(opciones: readonly (readonly Cercano[])[], usados: readonly number[] = []): number {
  if (usados.length === opciones.length) return 0;
  let menor = Infinity;
  for (const { color, distancia } of opciones[usados.length]) {
    if (!usados.includes(color)) menor = Math.min(menor, distancia + menorSuma(opciones, [...usados, color]));
  }
  return menor;
}

/** La combinación que más se parece a las prendas: a igualdad, la de número más bajo. null = ninguna las tiene a todas. */
function laMasParecida(prendas: readonly PorCombinacion[]): number | null {
  const [primera, ...otras] = [...prendas].sort((a, b) => a.size - b.size);
  let mejor: { numero: number; suma: number } | null = null;
  for (const numero of primera.keys()) {
    if (!otras.every((otra) => otra.has(numero))) continue;
    // Redondeada: dos sumas iguales no se desempatan por los decimales.
    const suma = Math.round(menorSuma(prendas.map((prenda) => prenda.get(numero)!)) * 1e6);
    if (suma === Infinity) continue;
    if (!mejor || suma < mejor.suma || (suma === mejor.suma && numero < mejor.numero)) mejor = { numero, suma };
  }
  return mejor && mejor.numero;
}

const coincidencia = (numero: number, prendas: readonly Garment[], puntos: number): CoincidenciaWada => ({
  numero,
  colores: COMBINACIONES.get(numero)!,
  prendas,
  puntos,
});

/** null = no se parecen a ninguna, o falta una de las tres prendas. Cuenta la primera de cada zona, y solo su color principal. */
export function coincidenciaWada(garments: readonly Garment[]): CoincidenciaWada | null {
  const look = ZONAS.flatMap((zona) => garments.find(({ category }) => CATEGORY_ZONE[category] === zona) ?? []);
  if (look.length < ZONAS.length) return null;
  const cercanos = look.map(({ colorHex }) => cercanosDe(colorHex));

  const deTres = laMasParecida(cercanos.map((prenda) => prenda.deTres));
  if (deTres !== null) return coincidencia(deTres, look, WADA_DE_TRES.puntos);

  const esNeutra = (garment: Garment) => isNeutralIn(garment, hexToHsl(garment.colorHex));
  for (const neutra of look) {
    const par = look.filter((garment) => garment !== neutra);
    const deDos = laMasParecida(cercanos.filter((_, i) => look[i] !== neutra).map((prenda) => prenda.deDos));
    // Si es neutra se mira al final: casi nunca hace falta.
    if (deDos !== null && esNeutra(neutra) && !par.some(esNeutra)) return coincidencia(deDos, par, WADA_DE_DOS.puntos);
  }
  return null;
}
