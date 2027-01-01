export interface Cuadro {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

export interface QueLleva {
  cabeza: boolean;
  lentes: boolean;
  medias: boolean;
  bolso: boolean;
  calzado: boolean;
}

export type CuadrosDelCollage = Record<'arriba' | 'abajo', Cuadro> & Partial<Record<keyof QueLleva, Cuadro>>;

const MARGEN = 8;
const AIRE = 4;
/** El ancho de la gorra, a la izquierda del calzado, y de las medias y el bolso, a la derecha. */
const PARTE_DEL_COSTADO = 0.24;
/** La fila de abajo, con el calzado: una foto cuadrada necesita alto para no quedar chica. */
const PARTE_DE_ABAJO = 0.42;
const PARTE_DE_LOS_LENTES = 0.26;

/**
 * La ropa arriba, el calzado abajo y los accesorios alrededor. Los cuadros nunca se pisan: cada foto lleva detrás el color del lienzo
 * y taparía a la otra. Lo que no está deja su lugar a lo demás.
 */
export function cuadrosDelCollage(ancho: number, alto: number, lleva: QueLleva): CuadrosDelCollage {
  const adentro = { ancho: ancho - MARGEN * 2, alto: alto - MARGEN * 2 };
  const hayAbajo = lleva.cabeza || lleva.medias || lleva.bolso || lleva.calzado;
  const altoAbajo = hayAbajo ? Math.round(adentro.alto * PARTE_DE_ABAJO) : 0;
  const altoArriba = adentro.alto - altoAbajo - (hayAbajo ? AIRE : 0);

  const anchoArriba = Math.round((adentro.ancho - AIRE) * 0.54);
  const xAbajo = MARGEN + anchoArriba + AIRE;
  const anchoPiernas = adentro.ancho - anchoArriba - AIRE;
  const altoLentes = lleva.lentes ? Math.round(altoArriba * PARTE_DE_LOS_LENTES) : 0;
  const yPiernas = MARGEN + altoLentes + (lleva.lentes ? AIRE : 0);

  const yFila = MARGEN + altoArriba + AIRE;
  const costado = Math.round(adentro.ancho * PARTE_DEL_COSTADO);
  const derecha = lleva.medias || lleva.bolso;
  const xCostado = MARGEN + adentro.ancho - costado;
  const altoMedias = lleva.medias && lleva.bolso ? Math.round((altoAbajo - AIRE) / 2) : altoAbajo;
  const xCalzado = MARGEN + (lleva.cabeza ? costado + AIRE : 0);

  return {
    arriba: { x: MARGEN, y: MARGEN, ancho: anchoArriba, alto: altoArriba },
    abajo: { x: xAbajo, y: yPiernas, ancho: anchoPiernas, alto: MARGEN + altoArriba - yPiernas },
    ...(lleva.lentes ? { lentes: { x: xAbajo, y: MARGEN, ancho: anchoPiernas, alto: altoLentes } } : {}),
    ...(lleva.cabeza ? { cabeza: { x: MARGEN, y: yFila, ancho: costado, alto: altoAbajo } } : {}),
    ...(lleva.calzado
      ? { calzado: { x: xCalzado, y: yFila, ancho: MARGEN + adentro.ancho - (derecha ? costado + AIRE : 0) - xCalzado, alto: altoAbajo } }
      : {}),
    ...(lleva.medias ? { medias: { x: xCostado, y: yFila, ancho: costado, alto: altoMedias } } : {}),
    ...(lleva.bolso ? { bolso: { x: xCostado, y: yFila + altoAbajo - altoMedias, ancho: costado, alto: altoMedias } } : {}),
  };
}
