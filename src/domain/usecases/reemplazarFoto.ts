import type { Garment } from '../entities/Garment';
import type { GarmentRepository } from '../repositories/GarmentRepository';
import type { PhotoStorage } from '../services/PhotoStorage';

/**
 * El único camino para cambiarle la foto a una prenda: guarda y comprueba la nueva, `ponerla` la deja en la base y recién ahí se borra la
 * que la prenda ya no usa. Devuelve lo que devolvió `ponerla`. Si algo falla lanza el error, y la prenda conserva la foto que tenía.
 */
export async function reemplazarFoto<T extends Garment | null>(
  id: string,
  { uri, espejada }: { uri: string; espejada: boolean },
  ponerla: (photoRef: string, prenda: Garment) => Promise<T>,
  repository: Pick<GarmentRepository, 'getById'>,
  photos: PhotoStorage,
): Promise<T | Garment> {
  const nueva = await photos.save(uri, espejada);
  let antes: Garment | null = null;
  let intento: { prenda: T } | { error: unknown };
  try {
    antes = await repository.getById(id); // después de subirla, que tarda: mientras tanto pudo cambiar de foto desde otra pantalla
    if (!antes) throw new Error('La prenda ya no existe.');
    intento = { prenda: await ponerla(nueva, antes) };
  } catch (error) {
    intento = { error };
  }
  const anterior = antes?.photoRef ?? null;
  const quedo = 'prenda' in intento && intento.prenda !== null;

  // La base puede contestar con un error y haber guardado igual (se cortó la red al responder): qué foto quedó lo dice la prenda.
  const ahora = await repository.getById(id).catch(() => undefined);
  if (ahora !== undefined) {
    // null = la borraron (y con ella su foto) o cambió la cuenta: no dice nada de la foto que tenía.
    const sobran = ahora ? [nueva, anterior].filter((ref) => ref !== ahora.photoRef) : [quedo ? anterior : nueva];
    for (const ref of sobran) if (ref !== null) await photos.remove(ref).catch(() => undefined); // a lo sumo queda un archivo de más
  } // sin saber cuál quedó no se borra ninguna

  if ('prenda' in intento) return intento.prenda;
  if (ahora?.photoRef === nueva) return ahora;
  throw intento.error;
}
