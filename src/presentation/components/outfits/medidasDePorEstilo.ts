import { ALTO_DE_DISENO } from './composicionDeLaCarta';
import { AL_BORDE, AIRE_ARRIBA, altoDelEncabezado, ANCHO_MAXIMO, FOTOS_MINIMAS, MARGEN_DE_TEXTO } from './medidasDelMazo';

/** Las medidas de "Por estilo" en una pantalla de 390 de ancho. */
const ANCHO_DE_PANTALLA = 390;
const LOOK = { ancho: 334, alto: 420 } as const;
const FALTA = { ancho: ANCHO_DE_PANTALLA - AL_BORDE * 2, alto: 482 } as const;
const MINIATURA = { ancho: 64, alto: 90 } as const;
export const RADIO_DE_CARTA = 30;
/** Entre una carta y la siguiente: con el margen de la izquierda, la siguiente asoma a la derecha. */
export const ENTRE_CARTAS = 12;
export const AIRE_DE_MINIATURAS = 12;

/** La letra de toda la sección crece hasta acá. */
export const TOPE = 1.3;
export const NOMBRE = { renglon: 26, cuenta: 17, aire: 5, linea: 6 } as const; // la línea de 4, con su borde
export const FRASE_DE_ESTILO = { renglon: 19, renglones: 2, minimo: 44 } as const; // 44: el botón "Accesorios"
export const AIRES = { nombres: 6, frase: 8, carta: 10 } as const; // lo que lleva arriba cada parte
export const TEXTO_DE_LOOK = { titulo: 26, entre: 2, cuenta: 20 } as const; // el título, siempre con lugar para dos renglones
export const TEXTO_DE_FALTA = { titulo: 26, detalle: 18, aire: 6, boton: 44, abajo: 14 } as const;
/** Lo que se ve de las miniaturas debajo de la carta, como mínimo. */
const ASOMAN_MINIATURAS = 40;
const DEBAJO_DE_FALTA = 8;

export interface MedidasDeCarta {
  ancho: number;
  alto: number;
  altoFotos: number;
}

export interface MedidasDePorEstilo {
  anchoDePantalla: number; // el del contenido
  hastaLaCarta: number; // desde el encabezado de la sección
  altoUtil: number; // lo que se ve entre la barra de estado y la de abajo
  altoFrase: number;
  look: MedidasDeCarta;
  falta: MedidasDeCarta;
  miniatura: { ancho: number; alto: number };
}

/**
 * Con el encabezado de la sección justo debajo de la barra de estado, la carta entra entera: en una pantalla baja ceden las fotos. Si hay
 * looks, abajo asoman además las miniaturas. `tapado` es lo que ocupan la barra de estado y la de abajo.
 */
export function medidasDePorEstilo(ventana: { width: number; height: number }, tapado: number, escalaDeLetra: number): MedidasDePorEstilo {
  const letra = Math.min(escalaDeLetra, TOPE);
  const anchoDePantalla = Math.min(ventana.width, ANCHO_MAXIMO);
  const escala = anchoDePantalla / ANCHO_DE_PANTALLA;
  const altoUtil = ventana.height - tapado;
  const altoNombres = Math.ceil((NOMBRE.renglon + NOMBRE.cuenta) * letra) + NOMBRE.aire + NOMBRE.linea;
  const altoFrase = Math.max(FRASE_DE_ESTILO.minimo, Math.ceil(FRASE_DE_ESTILO.renglon * FRASE_DE_ESTILO.renglones * letra));
  const hastaLaCarta = altoDelEncabezado(escalaDeLetra) + AIRES.nombres + altoNombres + AIRES.frase + altoFrase + AIRES.carta;

  const carta = (diseno: { ancho: number; alto: number }, altoTexto: number, debajo: number): MedidasDeCarta => {
    const libre = altoUtil - hastaLaCarta - debajo;
    const alto = Math.max(Math.min(Math.round(diseno.alto * escala), libre), altoTexto + Math.ceil(ALTO_DE_DISENO * FOTOS_MINIMAS));
    return { ancho: Math.round(diseno.ancho * escala), alto, altoFotos: alto - altoTexto };
  };
  const { titulo, entre, cuenta } = TEXTO_DE_LOOK;
  const textoDeLook = Math.ceil(AIRE_ARRIBA + entre + MARGEN_DE_TEXTO + (titulo * 2 + cuenta) * letra);
  const { detalle, aire, boton, abajo } = TEXTO_DE_FALTA;
  const textoDeFalta = Math.ceil(AIRE_ARRIBA + entre + aire + boton + abajo + (TEXTO_DE_FALTA.titulo + detalle * 2) * letra);
  return {
    anchoDePantalla,
    hastaLaCarta,
    altoUtil,
    altoFrase,
    look: carta(LOOK, textoDeLook, AIRE_DE_MINIATURAS + ASOMAN_MINIATURAS),
    falta: carta(FALTA, textoDeFalta, DEBAJO_DE_FALTA),
    miniatura: { ancho: Math.round(MINIATURA.ancho * escala), alto: Math.round(MINIATURA.alto * escala) },
  };
}
