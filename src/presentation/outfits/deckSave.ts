import type { Outfit } from '../../domain/entities/Outfit';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';

export type DeckSaveResult = 'saved' | 'already' | 'skipped' | 'failed';

export const SAVE_ERROR_MESSAGE = 'No se pudo guardar el outfit. Probá de nuevo.';
export const ALREADY_SAVED_MESSAGE = 'Este outfit ya estaba en Guardados.';

/** Lo que se guarda de una carta del mazo por color: todas sus prendas (arriba, abajo y calzado si tiene). */
export function savedFromDeck(outfit: Outfit): SavedOutfit {
  return { id: outfit.id, garmentIds: outfit.garments.map((garment) => garment.id), styleId: null, title: outfit.title };
}

/**
 * Lo que pasa al decidir una carta (corazón o deslizar a la derecha = 'save'). Si ya estaba guardada no la quita:
 * el mazo solo agrega. `save` es la escritura (devuelve false si falló).
 */
export async function saveDeckDecision(
  outfit: Outfit,
  decision: 'save' | 'skip',
  isSaved: (id: string) => boolean,
  save: (outfit: SavedOutfit) => Promise<boolean>,
): Promise<DeckSaveResult> {
  if (decision !== 'save') return 'skipped';
  if (isSaved(outfit.id)) return 'already';
  return (await save(savedFromDeck(outfit))) ? 'saved' : 'failed';
}
