import { AIRE_ABAJO, AIRE_ARRIBA, ALTO_DEL_BOTON } from '../garmentForm/medidasDelPie';

export const LADO = 20;
export const MAX_CONTENT_WIDTH = 480;
/** Lo que mide BarraDeAtras sin el área segura. */
export const BARRA = 48;

/** Menos que esto no se distingue la prenda: con letra muy grande, lo que no entra se ve deslizando. */
const ALTO_MINIMO = 160;
/** Desde acá la foto ya es grande: lo que sobra es para que la ficha entera entre sin deslizar. */
const ALTO_COMODO = 240;

const NOMBRE = 44;
const RENGLON_DEL_NOMBRE = 34;
const MAX_ESCALA_DEL_NOMBRE = 1.5;
const RENGLON = 18;
const FILAS = 226;
const ACCION = 44; // "Volver a analizar con IA"

export interface Pantalla {
  ancho: number;
  alto: number;
  margenes: { top: number; bottom: number };
  letra: number; // la escala de la letra del sistema
}

export const anchoDelContenido = (ancho: number) => Math.min(ancho, MAX_CONTENT_WIDTH) - LADO * 2;

/** Más alta que ancha no hace falta: las fotos son cuadradas. */
const entreLimites = (alto: number, ancho: number) => Math.round(Math.max(ALTO_MINIMO, Math.min(alto, anchoDelContenido(ancho))));

const altoDelNombre = (letra: number) => Math.max(NOMBRE, RENGLON_DEL_NOMBRE * Math.min(letra, MAX_ESCALA_DEL_NOMBRE));

/** La foto de la ficha cede alto para que se vean el nombre y las cuatro filas y, si es grande igual, también lo que va debajo. */
export function altoDeLaFoto({ ancho, alto, margenes, letra }: Pantalla): number {
  const pie = AIRE_ARRIBA + ALTO_DEL_BOTON + Math.max(margenes.bottom, AIRE_ABAJO);
  const libre = alto - margenes.top - BARRA - pie;
  const datos = altoDelNombre(letra) + RENGLON * letra + FILAS + 22; // 22: los espacios de arriba, de abajo y del medio
  const resto = RENGLON * letra + 8 + ACCION;
  return entreLimites(Math.max(libre - datos - resto, Math.min(libre - datos, ALTO_COMODO)), ancho);
}

/** Lo que deja arriba una hoja del iPhone, además de la barra de estado. */
export const ASOMA = 10;
export const ENCABEZADO = 52;
export const SEPARACION = 16;
export const RENGLON_DE_LA_FRASE = 22;
export const ENTRE_MINIATURAS = 10;
export const ENTRE_BOTONES = 4;

/** Paradas, para que las dos prendas vayan una arriba de la otra. */
export function medidasDeMiniatura(ancho: number): { ancho: number; alto: number } {
  const una = Math.floor((anchoDelContenido(ancho) - ENTRE_MINIATURAS * 2) / 3);
  return { ancho: una, alto: Math.ceil(una * 1.3) };
}

/** La foto de "recién cargada" cede alto para que se vean la frase, en dos renglones, y las miniaturas. */
export function altoDeLaRecienCargada({ ancho, alto, margenes, letra }: Pantalla): number {
  const pie = AIRE_ARRIBA + ALTO_DEL_BOTON * 2 + ENTRE_BOTONES + Math.max(margenes.bottom, AIRE_ABAJO);
  const libre = alto - margenes.top - ASOMA - ENCABEZADO - pie;
  const texto = altoDelNombre(letra) + RENGLON_DE_LA_FRASE * letra * 2 + SEPARACION * 2 + 8;
  return entreLimites(libre - texto - medidasDeMiniatura(ancho).alto, ancho);
}
