import type { OutfitFeedback } from '../../domain/entities/OutfitFeedback';
import type { OutfitFeedbackRepository } from '../../domain/repositories/OutfitFeedbackRepository';

/** Sin Supabase configurado no hay dónde guardar los swipes: el mazo funciona igual, sin aprender. */
export class DisabledOutfitFeedbackRepository implements OutfitFeedbackRepository {
  async add(): Promise<void> {}

  async remove(): Promise<void> {}

  async listRecent(): Promise<OutfitFeedback[]> {
    return [];
  }
}
