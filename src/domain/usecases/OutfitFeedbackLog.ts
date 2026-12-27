import type { OutfitFeedback } from '../entities/OutfitFeedback';
import type { OutfitFeedbackRepository } from '../repositories/OutfitFeedbackRepository';

/** Registra un swipe del mazo por color (el evento ya trae su id: lo arma la pantalla con feedbackFromOutfit). */
export class RecordOutfitFeedback {
  constructor(private readonly repository: OutfitFeedbackRepository) {}

  execute(feedback: OutfitFeedback): Promise<void> {
    return this.repository.add(feedback);
  }
}

/** "Deshacer": borra un swipe por su id. */
export class RemoveOutfitFeedback {
  constructor(private readonly repository: OutfitFeedbackRepository) {}

  execute(id: string): Promise<void> {
    return this.repository.remove(id);
  }
}
