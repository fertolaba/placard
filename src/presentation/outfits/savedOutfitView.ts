import { CATEGORY_ZONE, type BodyZone, type Garment } from '../../domain/entities/Garment';
import type { Outfit } from '../../domain/entities/Outfit';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import { scoreOutfit } from '../../domain/services/colorHarmony';
import { echoBonus, explainOutfit } from '../../domain/services/outfitExplanation';
import { STYLE_REFERENCES } from '../../domain/services/styleCatalog';
import { rateOutfit, type OutfitRating } from '../../domain/usecases/SuggestOutfits';
import type { StyleVariant } from './styleVariants';

export type SavedFilter = 'todos' | 'color' | 'estilo';

export interface SavedOutfitView {
  saved: SavedOutfit;
  garments: Garment[];
  variant: StyleVariant;
  /** Las que no entran en `variant`, que lleva una por zona: el look de una foto puede tener dos capas arriba. */
  extras: Garment[];
  title: string;
  origin: string; // "Por color", el nombre del estilo o "Look de …"
  /** Calificación con las reglas actuales (coherencia y paleta); null si al look le falta arriba o abajo. */
  rating: OutfitRating | null;
  /** Por qué ya no combina con las reglas actuales; null si combina o si está incompleto. Nunca se borra solo. */
  conflict: string | null;
}

/**
 * Arma lo que muestra Guardados. Una prenda borrada deja su zona vacía y el look queda incompleto;
 * devuelve null solo si no queda ninguna prenda para mostrar.
 * El match se recalcula con las reglas actuales del mazo (color, coherencia y paleta), sin tocar lo guardado: un look
 * guardado antes de una regla nueva que ahora la rompe queda marcado con `conflict`.
 */
export function savedOutfitView(saved: SavedOutfit, wardrobe: ReadonlyMap<string, Garment>): SavedOutfitView | null {
  const garments = saved.garmentIds.flatMap((id) => wardrobe.get(id) ?? []);
  if (garments.length === 0) return null;
  const inZone = (zone: BodyZone) => garments.find((item) => CATEGORY_ZONE[item.category] === zone) ?? null;
  const top = inZone('torso');
  const bottom = inZone('piernas');

  const shoe = inZone('pies');
  const { referente } = saved;
  const rating = top && bottom ? rateOutfit(top, bottom, shoe) : null;

  const styleName = STYLE_REFERENCES.find((reference) => reference.id === saved.styleId)?.name;
  return {
    saved,
    garments,
    extras: garments.filter((item) => item !== top && item !== bottom && item !== shoe),
    variant: {
      id: saved.id,
      top,
      bottom,
      shoe,
      // El de una foto tiene las que se veían en ella: está completo si no se borró ninguna.
      complete: referente === undefined ? garments.length === 3 : garments.length === saved.garmentIds.length,
      // Sin arriba o abajo no hay coherencia que medir: queda solo el color, como antes.
      matchPercent: rating?.matchPercent ?? Math.min(100, scoreOutfit(garments.map((item) => item.colorHex)) + echoBonus(garments)),
    },
    // Si solo queda el calzado, no hay arriba ni abajo para nombrar el look.
    title: saved.title ?? ([top, bottom].flatMap((item) => (item ? [item.name] : [])).join(' + ') || garments[0].name),
    origin: referente === undefined ? (styleName ?? 'Por color') : `Look de ${referente}`,
    rating,
    // El de una foto copia el look de otra persona: nunca "dejó" de combinar.
    conflict: referente === undefined ? (rating?.conflict ?? null) : null,
  };
}

export function matchesSavedFilter(view: SavedOutfitView, filter: SavedFilter): boolean {
  if (filter === 'todos') return true;
  if (filter === 'estilo') return view.saved.styleId !== null;
  return view.saved.styleId === null && view.saved.referente === undefined;
}

/** Lo que necesita la ventana "Ver por qué", la misma de Outfits. */
export function savedOutfitDetail({ saved, garments, variant, title, rating, conflict }: SavedOutfitView): Outfit {
  const explanation = explainOutfit(garments);
  return {
    id: saved.id,
    garments,
    matchPercent: variant.matchPercent,
    title,
    ...(rating?.sharedStyle ? { sharedStyle: rating.sharedStyle } : {}),
    ...(rating?.lookFormality ? { lookFormality: rating.lookFormality } : {}),
    ...(conflict ? { conflict } : {}),
    summary: garments.map((garment) => garment.colorName).join(' + '),
    description: explanation.description,
    explanation,
  };
}
