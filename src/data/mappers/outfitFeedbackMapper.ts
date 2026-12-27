import { isFeedbackValue, type OutfitFeedback } from '../../domain/entities/OutfitFeedback';
import { isStyleId } from '../../domain/entities/StyleReference';
import { isColorRule } from '../../domain/services/outfitExplanation';
import { outfitKey } from '../../domain/services/outfitPreferences';

/** Forma de la fila en la tabla public.outfit_feedback (ver supabase/migrations/20261203000000_outfit_feedback.sql). */
export interface OutfitFeedbackRow {
  id: string;
  outfit_key: string;
  garment_ids: unknown; // text[]: [arriba, abajo] o [arriba, abajo, calzado]
  palette_rule: string | null;
  shared_style: string | null;
  value: string;
  created_at: string;
}

export const OUTFIT_FEEDBACK_COLUMNS = 'id, outfit_key, garment_ids, palette_rule, shared_style, value, created_at';

export function toOutfitFeedbackRow(feedback: OutfitFeedback, userId: string) {
  return {
    id: feedback.id,
    user_id: userId,
    outfit_key: feedback.outfitKey,
    garment_ids: feedback.garmentIds,
    palette_rule: feedback.paletteRule,
    shared_style: feedback.sharedStyleId,
    value: feedback.value,
    created_at: feedback.createdAt.toISOString(),
  };
}

const isGarmentIds = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length >= 2 && value.length <= 3 && value.every((id) => typeof id === 'string' && id !== '');

/**
 * La fila como evento, o null si está dañada (no cuenta para el aprendizaje). Una regla o un estilo que la app ya no
 * conoce quedan en null (neutros). La clave se recalcula con outfitKey: siempre es la misma que usa el mazo.
 */
export function fromOutfitFeedbackRow(row: OutfitFeedbackRow): OutfitFeedback | null {
  if (typeof row.id !== 'string' || !isGarmentIds(row.garment_ids) || !isFeedbackValue(row.value)) return null;
  const createdAt = new Date(row.created_at);
  if (Number.isNaN(createdAt.getTime())) return null;
  return {
    id: row.id,
    outfitKey: outfitKey(row.garment_ids),
    garmentIds: [...row.garment_ids],
    paletteRule: isColorRule(row.palette_rule) ? row.palette_rule : null,
    sharedStyleId: isStyleId(row.shared_style) ? row.shared_style : null,
    value: row.value,
    createdAt,
  };
}
