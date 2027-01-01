import type { Garment } from '../entities/Garment';

/**
 * Una copia temporal, en su sentido original, de una foto que se guardó espejada: así el buscador la reconoce. Queda en la carpeta de
 * la cuenta, donde la función la encuentra sola: la app nunca le manda una dirección.
 */
export interface CopiaParaBuscar {
  dejar(prenda: Pick<Garment, 'id' | 'imageUri'>): Promise<void>;
  /** No falla si ya no está: la función también la borra. */
  quitar(garmentId: string): Promise<void>;
}

/** Cómo empieza el nombre de una copia. El de una foto empieza con la fecha y termina con su extensión: nunca se confunden. */
export const PREFIJO_DE_COPIA = 'buscar-';

/** El nombre de la copia es siempre el mismo para esa prenda: si una quedó suelta, la próxima la reemplaza. */
export const rutaDeLaCopia = (userId: string, garmentId: string): string => `${userId}/${PREFIJO_DE_COPIA}${garmentId}`;
