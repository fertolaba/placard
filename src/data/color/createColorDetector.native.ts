import type { ColorDetector } from '../../domain/services/ColorDetector';
import { detectGarmentColorFromPixels } from '../../domain/services/colorDetection';
import { pixelesDeFoto } from './pixelesDeFoto';

const SAMPLE_SIZE = 48; // la foto se reduce a 48 x 48 píxeles antes de analizarla (rápido y liviano)

/** Versión para iPhone y Android: lee los píxeles de la foto con Skia (viene incluida en Expo Go). */
export function createColorDetector(): ColorDetector {
  return {
    async detect(photoUri) {
      try {
        const pixels = await pixelesDeFoto(photoUri, SAMPLE_SIZE);
        return pixels && detectGarmentColorFromPixels(pixels, SAMPLE_SIZE, SAMPLE_SIZE);
      } catch (error) {
        console.warn('[detección de color] no se pudo analizar la foto:', error);
        return null;
      }
    },
  };
}
