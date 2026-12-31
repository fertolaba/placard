import { Image } from 'expo-image';
import { fondoDesdePixeles, type DetectorDeFondo } from '../../domain/services/FondoDeFoto';
import { pixelesDeFoto } from '../color/pixelesDeFoto';

const LADO = 48;

/** La copia que ya bajó la pantalla (misma clave que usan las fotos de prendas): así no se la baja dos veces. */
async function copiaLocal(clave: string): Promise<string | null> {
  const path = await Image.getCachePathAsync(clave).catch(() => null);
  if (!path) return null;
  return path.startsWith('file:') ? path : `file://${path}`;
}

/** Versión para iPhone y Android: mira los píxeles del borde con Skia (viene incluida en Expo Go). */
export function createDetectorDeFondo(): DetectorDeFondo {
  return {
    async detectar({ photoRef, imageUri, id }) {
      if (imageUri === null) return null;
      try {
        const local = await copiaLocal(photoRef ?? id);
        const deLaCopia = local === null ? null : await pixelesDeFoto(local, LADO).catch(() => null);
        const pixels = deLaCopia ?? (await pixelesDeFoto(imageUri, LADO));
        return pixels && fondoDesdePixeles(pixels, LADO, LADO);
      } catch (error) {
        // El mensaje puede traer la dirección firmada de la foto: no va a la consola.
        console.warn('[fondo de foto] no se pudo leer una foto:', error instanceof Error ? error.name : 'error');
        return null;
      }
    },
  };
}
