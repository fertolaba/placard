import type { OutfitFeedback } from '../entities/OutfitFeedback';

/**
 * Los swipes del mazo por color de la cuenta con sesión. El aprendizaje es un extra: una implementación que no puede
 * leer o escribir (por ejemplo, porque falta la tabla) lo avisa en la consola y sigue sin aprender, sin cortar el mazo.
 */
export interface OutfitFeedbackRepository {
  /** Registra un evento con el id que ya trae. */
  add(feedback: OutfitFeedback): Promise<void>;
  /** Borra un evento por su id ("Deshacer"). Si no existe, no hace nada. */
  remove(id: string): Promise<void>;
  /** Los eventos recientes (ver FEEDBACK_MEMORY_DAYS), del más nuevo al más viejo. */
  listRecent(): Promise<OutfitFeedback[]>;
}
