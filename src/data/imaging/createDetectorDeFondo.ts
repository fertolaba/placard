import type { DetectorDeFondo } from '../../domain/services/FondoDeFoto';

/** Versión para la web: Skia necesitaría una configuración extra, así que no se sabe el fondo. En el celular va el ".native" de al lado. */
export function createDetectorDeFondo(): DetectorDeFondo {
  return { detectar: async () => null };
}
