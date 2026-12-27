import { container } from '../../core/di/container';
import { DeckFeedback } from '../outfits/deckFeedback';

/**
 * Uno por sesión de la app (vive mientras la app está abierta): así el contador de descartes y el aviso de
 * aprendizaje no se reinician al cambiar de pestaña.
 */
export const deckFeedback = new DeckFeedback(
  {
    add: (feedback) => container.recordOutfitFeedback.execute(feedback),
    remove: (id) => container.removeOutfitFeedback.execute(id),
  },
  container.newEventId,
);
