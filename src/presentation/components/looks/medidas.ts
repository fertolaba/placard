/** Todas las fotos del carrusel de looks miden lo mismo, también las que están en espera. */
export const LOOK_WIDTH = 220;
export const LOOK_HEIGHT = 290;
export const LOOK_GAP = 12;
export const LOOK_RADIUS = 16;

/** La tarjeta de sumar, al final del carrusel: más chica, porque es opcional. */
export const SUMAR_SIZE = 140;

/** De dónde salió cada foto de la web, en un renglón debajo de la tarjeta. */
export const SITIO = { margen: 6, letra: 12, renglon: 16, maxEscala: 1.5 };

/**
 * Lo que mide el carrusel de alguien del buscador. El renglón del sitio se reserva desde la espera: el alto no cambia
 * cuando llegan las fotos ni al deslizar hasta la primera que lo tiene.
 */
export function altoConSitio(fontScale: number): number {
  return LOOK_HEIGHT + SITIO.margen + Math.ceil(SITIO.renglon * Math.min(fontScale, SITIO.maxEscala));
}
