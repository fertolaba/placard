import type { BodyZone } from '../../domain/entities/Garment';
import { ZONA_DE_LUGAR, type LugarDeLook } from '../../domain/entities/PrendaDeFoto';

export interface Medidas {
  ancho: number;
  alto: number;
}

export interface Cuadro extends Medidas {
  x: number;
  y: number;
}

/** De arriba hacia abajo, como se ve la persona en la foto de al lado. `parte` es cuánto alto se lleva cada fila. */
const FILAS: readonly { zona: BodyZone; parte: number }[] = [
  { zona: 'torso', parte: 38 },
  { zona: 'piernas', parte: 40 },
  { zona: 'pies', parte: 22 },
];

/** Entre una prenda y otra. No se superponen: muchas fotos tienen fondo, y una taparía a la otra. */
export const SEPARACION = 6;

/**
 * Dónde va cada prenda del look, en puntos y en el mismo orden en que llegan. Las del mismo lugar del cuerpo van lado a lado,
 * y si a la foto le falta un lugar (los pies que no se ven), los otros se reparten su alto.
 */
export function zonasDelLook(lugares: readonly LugarDeLook[], lienzo: Medidas): Cuadro[] {
  const filas = FILAS.map(({ zona, parte }) => ({
    parte,
    indices: lugares.flatMap((lugar, indice) => (ZONA_DE_LUGAR[lugar] === zona ? [indice] : [])),
  })).filter(({ indices }) => indices.length > 0);
  const partes = filas.reduce((suma, { parte }) => suma + parte, 0);
  const altoUtil = lienzo.alto - SEPARACION * (filas.length - 1);

  const cuadros = new Array<Cuadro>(lugares.length);
  let y = 0;
  for (const { parte, indices } of filas) {
    const alto = (altoUtil * parte) / partes;
    const ancho = (lienzo.ancho - SEPARACION * (indices.length - 1)) / indices.length;
    indices.forEach((indice, columna) => {
      cuadros[indice] = { x: columna * (ancho + SEPARACION), y, ancho, alto };
    });
    y += alto + SEPARACION;
  }
  return cuadros;
}
