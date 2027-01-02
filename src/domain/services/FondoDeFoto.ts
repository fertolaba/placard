import type { Garment } from '../entities/Garment';

/** Dónde está la prenda en su foto, en partes de 0 a 1 del ancho y del alto. */
export interface RectanguloDePrenda {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** Qué hay detrás de la prenda en su foto. */
export type FondoDeFoto =
  | { tipo: 'transparente' } // ya se le quitó el fondo
  // Blanco o gris claro parejo; `luz`, de 0 a 1, es qué tan claro. `prenda`: null = se midió y no es confiable; sin valor = falta medirla.
  | { tipo: 'claro'; luz: number; prenda?: RectanguloDePrenda | null }
  | { tipo: 'otro' }; // un piso, una cama, una pared de color

/** La foto de una prenda, o una recién sacada que todavía no se guardó: sin `photoRef`, y con su dirección como `id`. */
export type FotoDePrenda = Pick<Garment, 'id' | 'photoRef' | 'imageUri'>;

/** Mira la foto y dice qué fondo tiene; null si no se pudo leer (o en la web). */
export interface DetectorDeFondo {
  detectar(foto: FotoDePrenda): Promise<FondoDeFoto | null>;
}

/** El borde de la foto donde se mira: ahí está el fondo, porque la prenda suele ir al medio. */
const BORDE = 0.07;
const ALFA_MINIMO = 128;
/** Con esta parte del borde sin nada, a la foto ya se le quitó el fondo. */
const PARTE_TRANSPARENTE = 0.3;
/** Con esta parte del borde clara, el fondo es claro: el resto puede ser la prenda, que a veces llega hasta el borde. */
const PARTE_CLARA = 0.75;
/** Un blanco o un gris claro: el canal más oscuro llega hasta acá, y los tres son casi iguales. */
const CLARO_DESDE = 195;
const TINTE_MAXIMO = 24;

/** Qué fondo tiene una foto, por los píxeles (RGBA) de su borde. */
export function fondoDesdePixeles(pixels: ArrayLike<number>, width: number, height: number): FondoDeFoto {
  const ancho = Math.max(1, Math.round(Math.min(width, height) * BORDE));
  const luces: number[] = [];
  let mirados = 0;
  let vacios = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const enElBorde = x < ancho || y < ancho || x >= width - ancho || y >= height - ancho;
      if (!enElBorde) continue;
      mirados++;
      const i = (y * width + x) * 4;
      if (pixels[i + 3] < ALFA_MINIMO) {
        vacios++;
        continue;
      }
      const menor = Math.min(pixels[i], pixels[i + 1], pixels[i + 2]);
      const mayor = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]);
      if (menor >= CLARO_DESDE && mayor - menor <= TINTE_MAXIMO) luces.push(menor);
    }
  }
  if (mirados === 0) return { tipo: 'otro' };
  if (vacios / mirados >= PARTE_TRANSPARENTE) return { tipo: 'transparente' };
  if (luces.length / mirados < PARTE_CLARA) return { tipo: 'otro' };
  // No el promedio: con las sombras suaves de una esquina, casi todo el fondo tiene que poder llegar a blanco.
  luces.sort((a, b) => a - b);
  return { tipo: 'claro', luz: Math.round((luces[Math.floor(luces.length / 4)] / 255) * 100) / 100 };
}

/** Lo que se guardó antes de que se midiera la prenda. */
export const faltaMedir = (fondo: FondoDeFoto): boolean => fondo.tipo === 'claro' && fondo.prenda === undefined;

/** Con esta diferencia con el fondo, en algún canal, ya es la prenda. Baja: una remera blanca casi no se separa de una pared blanca. */
const DIFERENCIA_MINIMA = 10;
/** Apenas distinto del fondo: suelto es ruido, pero si llena parte de una línea es una prenda clara que casi no se ve. */
const DIFERENCIA_LEVE = 4;
const PARTE_LEVE = 0.1;
/** Un punto suelto puede ser ruido o una pelusa. */
const PUNTOS_POR_LINEA = 2;
const AREA_MINIMA = 0.15;
/** Si ocupa esto de ancho y de alto, no hay aire para recortar. */
const TODA_LA_FOTO = 0.98;

/**
 * El rectángulo que ocupa la prenda en una foto de fondo claro; null si la medida no es confiable. Ante la duda sobra lugar y no falta:
 * una sombra cuenta como prenda, y se suma un punto de cada lado porque la foto viene reducida.
 */
export function medirPrenda(pixels: ArrayLike<number>, width: number, height: number): RectanguloDePrenda | null {
  const borde = Math.max(1, Math.round(Math.min(width, height) * BORDE));
  const canales: [number[], number[], number[]] = [[], [], []];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x >= borde && y >= borde && x < width - borde && y < height - borde) continue;
      const i = (y * width + x) * 4;
      const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
      const menor = Math.min(r, g, b);
      if (pixels[i + 3] < ALFA_MINIMO || menor < CLARO_DESDE || Math.max(r, g, b) - menor > TINTE_MAXIMO) continue;
      canales[0].push(r);
      canales[1].push(g);
      canales[2].push(b);
    }
  }
  if (canales[0].length === 0) return null;
  const [fondoR, fondoG, fondoB] = canales.map((valores) => valores.sort((a, b) => a - b)[Math.floor(valores.length / 2)]);

  const columnas = new Array<number>(width).fill(0);
  const filas = new Array<number>(height).fill(0);
  const columnasLeves = new Array<number>(width).fill(0);
  const filasLeves = new Array<number>(height).fill(0);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (pixels[i + 3] < ALFA_MINIMO) continue;
      const diferencia = Math.max(Math.abs(pixels[i] - fondoR), Math.abs(pixels[i + 1] - fondoG), Math.abs(pixels[i + 2] - fondoB));
      if (diferencia < DIFERENCIA_LEVE) continue;
      columnasLeves[x]++;
      filasLeves[y]++;
      if (diferencia < DIFERENCIA_MINIMA) continue;
      columnas[x]++;
      filas[y]++;
    }
  }
  // Con las dos miradas: si no, de una remera blanca con una estampa grande se mediría solo la estampa.
  const hayEnColumna = (puntos: number, x: number) => puntos >= PUNTOS_POR_LINEA || columnasLeves[x] >= height * PARTE_LEVE;
  const hayEnFila = (puntos: number, y: number) => puntos >= PUNTOS_POR_LINEA || filasLeves[y] >= width * PARTE_LEVE;
  const [izquierda, arriba] = [columnas.findIndex(hayEnColumna), filas.findIndex(hayEnFila)];
  if (izquierda < 0 || arriba < 0) return null;
  const desdeX = Math.max(0, izquierda - 1) / width;
  const desdeY = Math.max(0, arriba - 1) / height;
  const ancho = Math.min(width, columnas.findLastIndex(hayEnColumna) + 2) / width - desdeX;
  const alto = Math.min(height, filas.findLastIndex(hayEnFila) + 2) / height - desdeY;
  if (ancho * alto < AREA_MINIMA || (ancho >= TODA_LA_FOTO && alto >= TODA_LA_FOTO)) return null;
  return { x: desdeX, y: desdeY, ancho, alto };
}
