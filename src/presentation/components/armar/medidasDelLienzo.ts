import type { BodyZone } from '../../../domain/entities/Garment';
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

/** El casillero de un accesorio, debajo del lienzo de "Armá tu outfit". */
export const ALTO_DE_CASILLERO = 86;
/** El de armar lleva un renglón más: "Con 3 accesorios.". El lugar está siempre, así el lienzo no cambia al sumar el primero. */
export const ALTO_DEL_TEXTO_DE_ARMAR = ALTO_DEL_TEXTO + 20;
/** Con los casilleros abajo, un poco menos que ALTO_MINIMO: en un iPhone chico entra todo sin deslizar. */
export const ALTO_MINIMO_DE_ARMAR = 300;

/** El lienzo de "Armá tu outfit": cede justo el alto de los casilleros y del renglón de más. */
export function altoDelLienzoDeArmar(altoLibre: number, escalaDeLetra: number): number {
  return Math.max(ALTO_MINIMO_DE_ARMAR, Math.floor(altoLibre - SEPARACION * 3 - ALTO_DE_CASILLERO - ALTO_DEL_TEXTO_DE_ARMAR * escalaDeLetra));
}

/** Arriba 40 %, abajo 38 % y calzado 22 %. Suman justo el alto de adentro. Sin calzado, las otras dos se reparten su lugar. */
export function altosDeFilas(altoDelLienzo: number, conCalzado = true): Record<Fila, number> {
  const adentro = altoDelLienzo - (BORDE + MARGEN_VERTICAL) * 2;
  const total = conCalzado ? 1 : 0.4 + 0.38;
  const arriba = Math.round((adentro * 0.4) / total);
  const abajo = conCalzado ? Math.round(adentro * 0.38) : adentro - arriba;
  return { arriba, abajo, calzado: adentro - arriba - abajo };
}

/** Del borde de afuera a las prendas, contando el borde de la tarjeta. */
export const MARGEN_DE_MINIATURA = 6;
export const AIRE_DE_MINIATURA = 4;
/** Las fotos suelen ser más altas que anchas: una arriba de la otra se leen mejor recién en una tarjeta bien parada. */
const PARADA_DESDE = 1.25;
/** Una arriba de la otra, el calzado va un poco más chico, como en el lienzo. */
const PARTE_DEL_CALZADO = 0.42;
const PARTE_DEL_CALZADO_DE_TRES = 0.28;

/** Dónde va cada prenda de una miniatura: una arriba de la otra o una al lado de la otra, lo que las deje más grandes. */
export function cuadrosDeMiniatura(
  zonas: readonly BodyZone[],
  ancho: number,
  alto: number,
): { apiladas: boolean; cuadros: { ancho: number; alto: number }[] } {
  const apiladas = alto >= ancho * PARADA_DESDE;
  const entre = AIRE_DE_MINIATURA * (zonas.length - 1);
  const [libreAncho, libreAlto] = [ancho - MARGEN_DE_MINIATURA * 2, alto - MARGEN_DE_MINIATURA * 2];
  const parteDe = (zona: BodyZone): number => {
    if (zonas.length === 1 || !zonas.includes('pies')) return 1 / zonas.length;
    const pies = zonas.length === 2 ? PARTE_DEL_CALZADO : PARTE_DEL_CALZADO_DE_TRES;
    return zona === 'pies' ? pies : (1 - pies) / (zonas.length - 1);
  };
  const cuadros = zonas.map((zona) =>
    apiladas
      ? { ancho: libreAncho, alto: Math.floor((libreAlto - entre) * parteDe(zona)) }
      : { ancho: Math.floor((libreAncho - entre) / zonas.length), alto: libreAlto },
  );
  return { apiladas, cuadros };
}
