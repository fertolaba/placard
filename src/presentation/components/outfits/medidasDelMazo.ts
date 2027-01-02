import { ALTO_DE_DISENO, ANCHO_DE_DISENO } from './composicionDeLaCarta';

/** Las medidas de la carta en una pantalla de 390 de ancho. */
export const ALTO_DE_CARTA = 466;
/** Cuánto más abajo queda cada borde de atrás. */
export const PASO_DE_BORDE = 11;
export const BORDES = 2;
const AL_BORDE = 16;
const ANCHO_MAXIMO = 480; // el del contenido de la pantalla

// La franja de texto: aire, el título (dos renglones, siempre), la frase y la paleta.
export const TITULO = { renglon: 26, tope: 1.3 } as const;
export const FRASE = { renglon: 19, tope: 1.4 } as const;
export const AIRE_ARRIBA = 4;
export const AIRE_FRASE = 2;
const AIRE_PALETA = 9;
export const ALTO_PALETA = 8;
export const MARGEN_DE_TEXTO = 16;
const AIRES = AIRE_ARRIBA + AIRE_FRASE + AIRE_PALETA + ALTO_PALETA + MARGEN_DE_TEXTO;

/** Más chicas que esto, las fotos no se distinguen: con letra muy grande en un teléfono chico, la pantalla se desliza. */
const FOTOS_MINIMAS = 0.65;

export interface MedidasDelMazo {
  escala: number; // de los bordes de atrás y las esquinas
  gesto: number; // puntos de pantalla por unidad de deckPhysics: en una pantalla grande no hay que arrastrar más
  ancho: number;
  alto: number;
  altoTitulo: number;
  altoFotos: number;
  asoman: number; // lo que se ve de los bordes de atrás, por debajo de la carta
}

/** La carta entera se achica hasta entrar en el alto libre, pero su letra no: las fotos ceden el lugar que necesita el texto. */
export function medidasDelMazo(anchoDeVentana: number, altoLibre: number, letra: number): MedidasDelMazo {
  const porAncho = (Math.min(anchoDeVentana, ANCHO_MAXIMO) - AL_BORDE * 2) / ANCHO_DE_DISENO;
  const porAlto = altoLibre / (ALTO_DE_CARTA + PASO_DE_BORDE * BORDES);
  const escala = Math.max(FOTOS_MINIMAS, Math.min(porAncho, porAlto));
  const altoTitulo = Math.ceil(TITULO.renglon * 2 * Math.min(letra, TITULO.tope));
  const altoTexto = Math.ceil(AIRES + altoTitulo + FRASE.renglon * Math.min(letra, FRASE.tope));
  const alto = Math.max(Math.round(ALTO_DE_CARTA * escala), altoTexto + Math.ceil(ALTO_DE_DISENO * FOTOS_MINIMAS));
  return {
    escala,
    gesto: Math.min(1, escala),
    ancho: Math.round(ANCHO_DE_DISENO * escala),
    alto,
    altoTitulo,
    altoFotos: alto - altoTexto,
    asoman: Math.ceil(PASO_DE_BORDE * BORDES * escala),
  };
}
