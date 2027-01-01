import type { Medidas } from './lugaresDeLooks';

/** Ancho ÷ alto. Pasando estos límites una foto se recorta apenas: tan finita, o tan chata, no se vería la ropa. */
const MAS_ANGOSTA = 1 / 2;
const MAS_ANCHA = 4 / 3;

/** Con la que se dibuja una foto en la grilla. Si las medidas no sirven, cuadrada: una sola no puede romper los demás lugares. */
export function proporcionDe({ ancho, alto }: Medidas): number {
  const proporcion = ancho / alto;
  return proporcion > 0 ? Math.min(Math.max(proporcion, MAS_ANGOSTA), MAS_ANCHA) : 1;
}

/** Los lugares todavía sin foto: distintos entre sí, y siempre los mismos, para que no salten de una espera a la otra. */
const PROPORCIONES_VACIAS = [3 / 4, 3 / 5, 4 / 5, 2 / 3, 5 / 7, 4 / 7];
export const MAX_VACIOS = PROPORCIONES_VACIAS.length;

/** `desde`: qué lugar de la lista ocupa el primero. */
export const proporcionesVacias = (desde: number, cuantos: number): number[] =>
  Array.from({ length: cuantos }, (_, i) => PROPORCIONES_VACIAS[(desde + i) % MAX_VACIOS]);

export interface LugarEnGrilla {
  izquierda: number;
  arriba: number;
  alto: number;
}

/**
 * Dónde va cada foto: en orden, a la columna más corta. Depende solo de las anteriores, así que sumar al final no mueve a
 * ninguna, y ninguna empieza más arriba que la que tiene antes: VoiceOver, que va por posición, las lee en el orden de la lista.
 */
export function armarGrilla(proporciones: readonly number[], ancho: number, separacion: number): LugarEnGrilla[] {
  const columnas = [0, 0]; // dónde termina cada una
  return proporciones.map((proporcion) => {
    const cual = columnas[1] < columnas[0] ? 1 : 0;
    const lugar = { izquierda: cual * (ancho + separacion), arriba: columnas[cual], alto: Math.round(ancho / proporcion) };
    columnas[cual] += lugar.alto + separacion;
    return lugar;
  });
}

export const altoDeLaGrilla = (lugares: readonly LugarEnGrilla[]): number =>
  lugares.reduce((alto, lugar) => Math.max(alto, lugar.arriba + lugar.alto), 0);

/** Por dónde va el scroll, de a media pantalla: la grilla se dibuja de nuevo al cambiar de tramo, no con cada píxel. */
export function tramoDe(y: number, pantalla: number): number {
  const paso = pantalla / 2;
  return Math.max(0, Math.floor(y / paso)) * paso;
}

/**
 * Hasta dónde tiene que llegar el contenido aunque se vayan lugares vacíos: si terminara más arriba que `fondo`, lo último que se
 * ve, las fotos se correrían solas bajo el dedo. También va de a media pantalla.
 */
export function pisoDe(fondo: number, contenido: number, pantalla: number): number {
  const paso = pantalla / 2;
  return Math.min(Math.ceil(Math.max(0, fondo) / paso) * paso, contenido);
}

/** Lo que se ve y, por lo menos, una pantalla más para cada lado. */
export const seDibuja = ({ arriba, alto }: LugarEnGrilla, tramo: number, pantalla: number): boolean =>
  arriba + alto >= tramo - pantalla && arriba <= tramo + pantalla * 2.5;

/** Cuántos lugares, desde el primero, conviene ir cargando: hasta unas dos pantallas más abajo de lo que se ve. */
export const cuantosCargar = (lugares: readonly LugarEnGrilla[], tramo: number, pantalla: number): number =>
  lugares.filter(({ arriba }) => arriba <= tramo + pantalla * 3).length;
