import type { Fila } from '../../../domain/services/armarOutfit';

export const BORDE = 1;
export const MARGEN_VERTICAL = 8;

/** Lo menos que mide el lienzo. Si con letra grande no entra todo, la pantalla se desliza en lugar de achicarlo más. */
export const ALTO_MINIMO = 320;
/** Lo que ocupan el título (un renglón) y dos renglones más, con la letra normal. */
export const ALTO_DEL_TEXTO = 72;
export const SEPARACION = 12;

/**
 * Casi todo el alto: lo que queda libre menos el lugar del texto, que crece con la letra. No depende del título de ahora: si uno
 * largo ocupa un renglón más, el lienzo no salta.
 */
export function altoDelLienzo(altoLibre: number, escalaDeLetra: number): number {
  return Math.max(ALTO_MINIMO, Math.floor(altoLibre - SEPARACION * 2 - ALTO_DEL_TEXTO * escalaDeLetra));
}

/** Arriba 40 %, abajo 38 % y calzado 22 %. Suman justo el alto de adentro. */
export function altosDeFilas(altoDelLienzo: number): Record<Fila, number> {
  const adentro = altoDelLienzo - (BORDE + MARGEN_VERTICAL) * 2;
  const arriba = Math.round(adentro * 0.4);
  const abajo = Math.round(adentro * 0.38);
  return { arriba, abajo, calzado: adentro - arriba - abajo };
}
