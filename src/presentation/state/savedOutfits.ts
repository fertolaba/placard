import { useSyncExternalStore } from 'react';
import { container } from '../../core/di/container';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';

// Estado compartido: guardar en Outfits tiene que verse en Guardados, y al revés.
let saved: readonly SavedOutfit[] = [];
let generation = 0; // sube cuando se deja de mostrar la cuenta actual: lo que llegue después se descarta
let pending = 0;
let queue: Promise<unknown> = Promise.resolve(); // las lecturas y escrituras van de a una, en orden
const listeners = new Set<() => void>();

function publish(next: readonly SavedOutfit[]): void {
  saved = next;
  listeners.forEach((listener) => listener());
}

function load(): void {
  const requested = generation;
  queue = queue
    .then(() => container.getSavedOutfits.execute())
    .then((list) => {
      if (requested === generation && pending === 0) publish(list);
    })
    .catch((error: unknown) => {
      console.error('[savedOutfits] No se pudieron leer los outfits guardados', error);
    });
}

/**
 * Al terminar una escritura: si es la última pendiente, se muestra lo que quedó guardado.
 * Si falló (o la cuenta cambió mientras tanto), se vuelve a leer lo que quedó guardado.
 */
function settle(requested: number, list: readonly SavedOutfit[] | null): void {
  pending -= 1;
  if (pending !== 0) return;
  if (list && requested === generation) publish(list);
  else if (listeners.size > 0) load();
}

function write(requested: number, run: () => Promise<SavedOutfit[]>): Promise<boolean> {
  pending += 1;
  const result = queue.then(run).then(
    (list) => {
      settle(requested, list);
      return true;
    },
    (error: unknown) => {
      console.error('[savedOutfits] No se pudo guardar el cambio en los outfits guardados', error);
      settle(requested, null); // vuelve a lo que quedó guardado
      return false;
    },
  );
  queue = result;
  return result;
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) load();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    // Sin pantallas abiertas (se cerró la sesión) se olvidan: la próxima cuenta no ve los de la anterior.
    if (listeners.size === 0) {
      generation += 1;
      saved = [];
    }
  };
}

/**
 * Se ve al instante y se escribe atrás; si falla la escritura, se vuelve a lo que quedó guardado.
 * Devuelve false si no se pudo escribir, para que la pantalla lo avise.
 */
export function toggleSavedOutfit(outfit: SavedOutfit): Promise<boolean> {
  const requested = generation;
  publish(saved.some((item) => item.id === outfit.id) ? saved.filter((item) => item.id !== outfit.id) : [outfit, ...saved]);
  return write(requested, () => container.toggleSavedOutfit.execute(outfit));
}

/** Deshacer: lo repone donde estaba. Si mientras tanto se volvió a guardar desde Outfits, no hace nada. */
export function restoreSavedOutfit(outfit: SavedOutfit, position: number): Promise<boolean> {
  if (saved.some((item) => item.id === outfit.id)) return Promise.resolve(true);
  const requested = generation;
  publish([...saved.slice(0, position), outfit, ...saved.slice(position)]);
  return write(requested, () => container.toggleSavedOutfit.execute(outfit, position));
}

/** La lista que se está mostrando (para tests y para leerla fuera de React). */
export function savedOutfitsSnapshot(): readonly SavedOutfit[] {
  return saved;
}

/** Para tests: suscribe sin React. */
export const subscribeSavedOutfits = subscribe;

export function useSavedOutfits(): readonly SavedOutfit[] {
  return useSyncExternalStore(
    subscribe,
    () => saved,
    () => saved,
  );
}
