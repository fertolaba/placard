import type { Garment } from '../../domain/entities/Garment';
import type { Outfit } from '../../domain/entities/Outfit';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';

export type DeckSaveResult = 'saved' | 'already' | 'skipped' | 'failed';

export const SAVE_ERROR_MESSAGE = 'No se pudo guardar el outfit. Probá de nuevo.';
export const ALREADY_SAVED_MESSAGE = 'Este outfit ya estaba en Guardados.';

/** Lo que se guarda de una carta del mazo por color: todas sus prendas (arriba, abajo y calzado si tiene) y, aparte, los accesorios que se ven. */
export function savedFromDeck(outfit: Outfit, accesorios: readonly Garment[] = []): SavedOutfit {
  return {
    id: outfit.id,
    garmentIds: outfit.garments.map((garment) => garment.id),
    styleId: null,
    title: outfit.title,
    ...(accesorios.length > 0 ? { accesorioIds: accesorios.map((garment) => garment.id) } : {}),
  };
}

/**
 * Lo que pasa al decidir una carta (corazón o deslizar a la derecha = 'save'). Si ya estaba guardada no la quita:
 * el mazo solo agrega. `isSaved` mira la combinación y no el id: una armada a mano tiene otro. `save` es la escritura
 * (devuelve false si falló). `accesorios` son los que muestra la carta: con el interruptor apagado, ninguno.
 */
export async function saveDeckDecision(
  outfit: Outfit,
  decision: 'save' | 'skip',
  isSaved: (garmentIds: readonly string[]) => boolean,
  save: (outfit: SavedOutfit) => Promise<boolean>,
  accesorios: readonly Garment[] = [],
): Promise<DeckSaveResult> {
  if (decision !== 'save') return 'skipped';
  const toSave = savedFromDeck(outfit, accesorios);
  if (isSaved(toSave.garmentIds)) return 'already';
  return (await save(toSave)) ? 'saved' : 'failed';
}
