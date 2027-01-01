import type { Garment } from '../entities/Garment';

/** Qué hay detrás de la prenda en su foto. */
export type FondoDeFoto =
  | { tipo: 'transparente' } // ya se le quitó el fondo
  | { tipo: 'claro'; luz: number } // blanco o gris claro parejo; `luz`, de 0 a 1, es qué tan claro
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
