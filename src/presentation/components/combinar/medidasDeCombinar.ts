import { MAX_OPCIONES } from '../../../domain/services/combinarPrenda';
import { altoDelLienzo, SEPARACION } from '../armar/medidasDelLienzo';

export const ENTRE_MINIATURAS = 8;
/** Con menos, en los iPhone anchos las dos prendas no irían una arriba de la otra. */
export const ALTO_DE_TARJETA = 85;
/** El renglón del porcentaje, con la letra normal. */
export const ALTO_DEL_PORCENTAJE = 16;
export const MAX_ESCALA_DEL_PORCENTAJE = 1.4;
/** La tarjeta con su porcentaje debajo. */
export const ALTO_DE_MINIATURA = ALTO_DE_TARJETA + ALTO_DEL_PORCENTAJE;
/** Más ancha, las dos prendas dejarían de ir una arriba de la otra. */
const ANCHO_MAXIMO = 68;

/** Entran las cinco sin deslizar. Con menos, miden lo mismo. */
export const anchoDeMiniatura = (ancho: number): number =>
  Math.min(ANCHO_MAXIMO, Math.floor((ancho - ENTRE_MINIATURAS * (MAX_OPCIONES - 1)) / MAX_OPCIONES));

/** Como en "Armá tu outfit", menos el lugar de las miniaturas. */
export function altoDeLaOpcion(altoLibre: number, escalaDeLetra: number, conMiniaturas: boolean): number {
  const porcentaje = ALTO_DEL_PORCENTAJE * Math.min(escalaDeLetra, MAX_ESCALA_DEL_PORCENTAJE);
  return altoDelLienzo(altoLibre - (conMiniaturas ? ALTO_DE_TARJETA + porcentaje + SEPARACION : 0), escalaDeLetra);
}
