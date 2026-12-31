import type { Garment } from './Garment';
import type { PrendaDeFoto } from './PrendaDeFoto';

/**
 * Cuánto se parece una prenda del placard a la de la foto. 'casi-igual': mismo subtipo, material y color, y corte igual o vecino.
 * 'parecida': subtipo y material iguales o cercanos, y color de la misma familia. 'reemplazo': cumple la función, pero cambia algo
 * importante. Sin el material o el subtipo de alguna de las dos no se puede decir 'casi-igual'.
 */
export type Parecido = 'casi-igual' | 'parecida' | 'reemplazo';

/** Una prenda de la foto y la del placard que ocupa su lugar. */
export interface PrendaRecreada {
  original: PrendaDeFoto;
  /** null = no hay ninguna que sirva: se ve su silueta punteada. */
  garment: Garment | null;
  parecido: Parecido | null; // null solo si no hay garment
  /** La diferencia más importante: "Mismo color, otra tela". null si no hay garment. */
  nota: string | null;
}

/** 'lejos' = menos de la mitad. */
export type ResultadoDelLook = 'completo' | 'muy-cerca' | 'buen-camino' | 'lejos';

/** El look de una foto armado con el placard. */
export interface LookRecreado {
  prendas: readonly PrendaRecreada[]; // una por cada prenda de la foto, en el mismo orden
  tengo: number; // las Casi iguales y las Parecidas; un reemplazo no cuenta
  total: number;
  faltantes: readonly PrendaDeFoto[]; // las que no cuentan en `tengo`, aunque tengan reemplazo
  resultado: ResultadoDelLook;
}

/** Las prendas que eligió la persona: el lugar de cada una en la foto (su posición en la lista) y el id de su prenda. */
export type Elecciones = ReadonlyMap<number, string>;

/** Una prenda del placard en la hoja para cambiar. */
export interface OpcionDePrenda {
  garment: Garment;
  parecido: Parecido; // si queda muy lejos es 'reemplazo': la persona la puede elegir igual
  nota: string; // corta: "Mismo color", "Altas y con más color"
}
