import type { Outfit } from '../../domain/entities/Outfit';
import type { OutfitFeedback } from '../../domain/entities/OutfitFeedback';
import { feedbackFromOutfit } from '../../domain/services/outfitPreferences';

/** Cuántos descartes en una sesión de la app hacen aparecer (una sola vez) el aviso de aprendizaje. */
export const LEARNING_NOTICE_AFTER = 3;
export const LEARNING_NOTICE = 'Vamos a mostrarte menos combinaciones así';
export const DISLIKE_MESSAGE = 'Idea descartada';
/** Cuánto dura el toast con "Deshacer" después de un descarte. */
export const UNDO_MS = 4000;

/** Dónde se escriben los swipes (en la app: los casos de uso del contenedor; en las pruebas, un repositorio falso). */
export interface FeedbackWriter {
  add(feedback: OutfitFeedback): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Lo que muestra el toast después de un descarte. */
export interface DeckUndo {
  eventId: string;
  index: number; // la posición de la carta en el mazo: "Deshacer" vuelve a ella
  message: string; // "Idea descartada" o, la primera vez que se llega al tercer descarte, el aviso de aprendizaje
}

/**
 * Registro de swipes del mazo por color y su "Deshacer", sin React.
 * - Cada swipe se registra en segundo plano: `record` vuelve enseguida y nunca tira errores, así el swipe no espera
 *   a la red ni se corta si Supabase falla (el error queda en la consola).
 * - Las escrituras van de a una y en orden: si se deshace un descarte antes de que termine su escritura, el borrado
 *   va después y el evento termina borrado; si todavía no había empezado, ni se escribe.
 * - Cuenta los descartes de la sesión de la app: el aviso de aprendizaje sale una sola vez (con el tercero).
 */
export class DeckFeedback {
  private queue: Promise<void> = Promise.resolve();
  private readonly cancelled = new Set<string>(); // deshechos: si su escritura no empezó, no se hace
  private readonly attempted = new Set<string>(); // su escritura ya empezó: deshacerlos necesita un borrado
  private dislikes = 0;
  private noticeShown = false;
  private last: DeckUndo | null = null; // el único descarte que se puede deshacer: el último

  constructor(
    private readonly writer: FeedbackWriter,
    private readonly newId: () => string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /**
   * Registra la decisión sobre la carta en la posición `index` ('save' = corazón o derecha; 'skip' = X o izquierda).
   * Devuelve lo que necesita el toast de "Deshacer" si fue un descarte; null si se guardó.
   */
  record(outfit: Outfit, decision: 'save' | 'skip', index: number): DeckUndo | null {
    let feedback: OutfitFeedback;
    try {
      feedback = feedbackFromOutfit(outfit, decision === 'save' ? 'like' : 'dislike', this.newId(), this.now());
    } catch (error) {
      report(error); // sin evento no hay aprendizaje ni "Deshacer", pero el swipe sigue
      this.setLast(null);
      return null;
    }
    this.enqueue(async () => {
      if (this.cancelled.has(feedback.id)) return;
      this.attempted.add(feedback.id);
      try {
        await this.writer.add(feedback);
      } finally {
        // Ya no se puede deshacer (hubo otro swipe): no hace falta recordarlo.
        if (!this.cancelled.has(feedback.id) && this.last?.eventId !== feedback.id) this.attempted.delete(feedback.id);
      }
    });
    if (feedback.value === 'like') {
      this.setLast(null); // después de guardar otra carta, "Deshacer" ya no aplica
      return null;
    }
    this.dislikes += 1;
    const notice = !this.noticeShown && this.dislikes >= LEARNING_NOTICE_AFTER;
    if (notice) this.noticeShown = true;
    const undo = { eventId: feedback.id, index, message: notice ? LEARNING_NOTICE : DISLIKE_MESSAGE };
    this.setLast(undo);
    return undo;
  }

  /**
   * Deshace el último descarte: borra su evento (o evita escribirlo), descuenta el descarte y devuelve la posición
   * de la carta para volver a mostrarla. null si ese descarte ya no se puede deshacer.
   * El aviso de aprendizaje no vuelve a salir aunque se deshaga el descarte que lo mostró: es una vez por sesión.
   */
  undo(eventId: string): { index: number } | null {
    if (this.last?.eventId !== eventId) return null;
    const { index } = this.last;
    this.cancelled.add(eventId);
    this.setLast(null);
    this.dislikes = Math.max(0, this.dislikes - 1);
    this.enqueue(async () => {
      try {
        if (this.attempted.has(eventId)) await this.writer.remove(eventId);
      } finally {
        this.attempted.delete(eventId);
        this.cancelled.delete(eventId);
      }
    });
    return { index };
  }

  /** Se fue el toast: ese descarte ya no se puede deshacer. */
  expire(eventId: string): void {
    if (this.last?.eventId === eventId) this.setLast(null);
  }

  /** Descartes que cuentan en esta sesión (los deshechos no). */
  get dislikeCount(): number {
    return this.dislikes;
  }

  /** Se resuelve cuando terminan las escrituras pendientes (lo usan las pruebas). */
  idle(): Promise<void> {
    return this.queue;
  }

  /** Cambia el descarte que se puede deshacer; el anterior ya no necesita que se recuerde si se escribió. */
  private setLast(next: DeckUndo | null): void {
    const previous = this.last;
    this.last = next;
    if (previous && !this.cancelled.has(previous.eventId)) this.attempted.delete(previous.eventId);
  }

  private enqueue(task: () => Promise<void>): void {
    this.queue = this.queue.then(task).catch(report);
  }
}

/** Sin los datos del swipe: solo qué pasó. */
function report(error: unknown): void {
  console.warn('[aprendizaje] No se pudo registrar un swipe del mazo; el mazo sigue igual.', error instanceof Error ? error.message : '');
}
