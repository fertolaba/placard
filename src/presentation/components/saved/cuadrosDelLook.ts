import { altosDeFilas, BORDE, MARGEN_VERTICAL } from '../armar/medidasDelLienzo';

export type PiezaDelLook = 'arriba' | 'abajo' | 'calzado' | 'cabeza' | 'lentes' | 'medias' | 'bolso';
export interface CuadroDelLook {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

const LADO = 10;
const AIRE = 4;
/** Lo que se lleva cada costado cuando hay accesorios. La ropa queda siempre en el medio. */
const PARTE_DEL_COSTADO = 0.22;

/**
 * Dónde va cada cosa de un look entero, como la ropa puesta: arriba, abajo y calzado en el medio, la gorra y los lentes a la altura de la
 * cabeza, el bolso en la cadera y las medias al lado del calzado. Nunca se pisan: cada foto lleva detrás el color del lienzo.
 */
export function cuadrosDelLook(ancho: number, alto: number, lleva: ReadonlySet<PiezaDelLook>): Partial<Record<PiezaDelLook, CuadroDelLook>> {
  const altos = altosDeFilas(alto, lleva.has('calzado'));
  const conCostados = (['cabeza', 'lentes', 'medias', 'bolso'] as const).some((pieza) => lleva.has(pieza));
  const costado = Math.round(ancho * PARTE_DEL_COSTADO);
  const xMedio = BORDE + LADO + (conCostados ? costado : 0);
  const medio = { x: xMedio, ancho: ancho - xMedio * 2 };
  const derecha = ancho - BORDE - LADO - costado + AIRE;
  const anchoCostado = costado - AIRE;

  const yArriba = BORDE + MARGEN_VERTICAL;
  const yAbajo = yArriba + altos.arriba;
  const yCalzado = yAbajo + altos.abajo;
  const fondo = yCalzado + altos.calzado;
  const altoMedias = Math.round(anchoCostado * 1.3);

  const todos: Record<PiezaDelLook, CuadroDelLook> = {
    arriba: { ...medio, y: yArriba + AIRE, alto: altos.arriba - AIRE * 2 },
    abajo: { ...medio, y: yAbajo + AIRE, alto: altos.abajo - AIRE * 2 },
    calzado: { ...medio, y: yCalzado + AIRE, alto: altos.calzado - AIRE * 2 },
    cabeza: { x: BORDE + LADO, y: yArriba + AIRE, ancho: anchoCostado, alto: anchoCostado },
    lentes: { x: derecha, y: yArriba + AIRE, ancho: anchoCostado, alto: anchoCostado },
    bolso: { x: derecha, y: yAbajo + AIRE, ancho: anchoCostado, alto: anchoCostado },
    medias: { x: BORDE + LADO, y: fondo - AIRE - altoMedias, ancho: anchoCostado, alto: altoMedias },
  };
  return Object.fromEntries(Object.entries(todos).filter(([pieza]) => lleva.has(pieza as PiezaDelLook)));
}
