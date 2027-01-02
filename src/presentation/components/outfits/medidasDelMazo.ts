import { ALTO_DE_DISENO, ANCHO_DE_DISENO } from './composicionDeLaCarta';

/** Las medidas de la carta en una pantalla de 390 de ancho. */
export const ALTO_DE_CARTA = 466;
/** Cuánto más abajo queda cada borde de atrás. */
export const PASO_DE_BORDE = 11;
export const BORDES = 2;
/** La carta con lo que asoma de los bordes de atrás. */
const ALTO_DEL_MAZO = ALTO_DE_CARTA + PASO_DE_BORDE * BORDES;
export const AL_BORDE = 16;
export const ANCHO_MAXIMO = 480; // el del contenido de la pantalla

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
export const FOTOS_MINIMAS = 0.65;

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
  const porAlto = altoLibre / ALTO_DEL_MAZO;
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

/** El encabezado de "Por estilo": "Por estilo" y "¿Cómo querés vestirte hoy?". Con la letra normal mide 56. */
export const ENCABEZADO = { borde: 3, rotulo: 20, entre: 2, titulo: 28, tope: 1.3 } as const;
/** Entre los botones del mazo y ese encabezado. */
export const AIRE_DEL_ENCABEZADO = 10;
/** Si para mostrarlo entero la carta se achica más que esto, asoma solo "Por estilo". */
const ESCALA_COMODA = 0.75;

export const altoDelEncabezado = (letra: number): number =>
  Math.ceil(ENCABEZADO.borde * 2 + ENCABEZADO.entre + (ENCABEZADO.rotulo + ENCABEZADO.titulo) * Math.min(letra, ENCABEZADO.tope));

/** Cuánto del alto libre deja el mazo para que, al abrir la pantalla, "Por estilo" asome justo arriba de la barra de abajo. */
export function lugarDelEncabezado(altoLibre: number, letra: number): number {
  const entero = AIRE_DEL_ENCABEZADO + altoDelEncabezado(letra);
  if ((altoLibre - entero) / ALTO_DEL_MAZO >= ESCALA_COMODA) return entero;
  return AIRE_DEL_ENCABEZADO + Math.ceil(ENCABEZADO.borde + ENCABEZADO.rotulo * Math.min(letra, ENCABEZADO.tope));
}
