import { Image } from 'expo-image';
import { fondoDesdePixeles, medirPrenda, type DetectorDeFondo } from '../../domain/services/FondoDeFoto';
import { pixelesEnTamanos } from '../color/pixelesDeFoto';

const LADO = 48;
/** Para medir la prenda hace falta más detalle que para el borde: el error es de un punto. */
const LADO_MEDIDA = 128;
const LADOS = [LADO, LADO_MEDIDA];

/** La copia que ya bajó la pantalla (misma clave que usan las fotos de prendas): así no se la baja dos veces. */
async function copiaLocal(clave: string): Promise<string | null> {
  const path = await Image.getCachePathAsync(clave).catch(() => null);
  if (!path) return null;
  return path.startsWith('file:') ? path : `file://${path}`;
}

/** Versión para iPhone y Android: mira los píxeles con Skia, el borde para el fondo y todos para medir la prenda (viene incluida en Expo Go). */
export function createDetectorDeFondo(): DetectorDeFondo {
  return {
    async detectar({ photoRef, imageUri, id }) {
      if (imageUri === null) return null;
      try {
        const local = await copiaLocal(photoRef ?? id);
        const deLaCopia = local === null ? null : await pixelesEnTamanos(local, LADOS).catch(() => null);
        const pixels = deLaCopia ?? (await pixelesEnTamanos(imageUri, LADOS));
        if (!pixels) return null;
        const fondo = fondoDesdePixeles(pixels[0], LADO, LADO);
        return fondo.tipo === 'claro' ? { ...fondo, prenda: medirPrenda(pixels[1], LADO_MEDIDA, LADO_MEDIDA) } : fondo;
      } catch (error) {
        // El mensaje puede traer la dirección firmada de la foto: no va a la consola.
        console.warn('[fondo de foto] no se pudo leer una foto:', error instanceof Error ? error.name : 'error');
        return null;
      }
    },
  };
}
