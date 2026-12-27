import type { ColorRule } from '../services/outfitExplanation';
import type { StyleId } from './StyleReference';

/** Lo que se decidió con una carta del mazo por color: corazón / deslizar a la derecha, o X / deslizar a la izquierda. */
export const FEEDBACK_VALUES = ['like', 'dislike'] as const;
export type FeedbackValue = (typeof FEEDBACK_VALUES)[number];

export const isFeedbackValue = (value: unknown): value is FeedbackValue =>
  typeof value === 'string' && (FEEDBACK_VALUES as readonly string[]).includes(value);

/**
 * Un swipe del mazo por color. Es un evento: no se edita; "Deshacer" lo borra por su id.
 * Con estos eventos el mazo aprende qué mostrar (ver services/outfitPreferences).
 */
export interface OutfitFeedback {
  id: string; // uuid generado en el teléfono: "Deshacer" puede borrarlo aunque la escritura siga en camino
  outfitKey: string; // la combinación exacta (ver outfitKey en services/outfitPreferences)
  garmentIds: string[]; // [arriba, abajo] o [arriba, abajo, calzado], en ese orden
  paletteRule: ColorRule | null; // la regla de color de la idea ("acento", "neutros"…); null = no se sabe
  sharedStyleId: StyleId | null; // el estilo en común de la idea; null = ninguno
  value: FeedbackValue;
  createdAt: Date;
}
