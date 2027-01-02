import { CATEGORY_ZONE, type BodyZone, type Garment } from '../../domain/entities/Garment';
import type { Outfit } from '../../domain/entities/Outfit';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import { accesoriosDelGuardado } from '../../domain/services/accesoriosDelLook';
import { leerCombinacion } from '../../domain/services/armarOutfit';
import { tienePrendaViva } from '../../domain/services/guardadosVivos';
import { colorMatch, explainOutfit, type OutfitExplanation } from '../../domain/services/outfitExplanation';
import { esPropio } from '../../domain/services/outfitsPropios';
import { STYLE_REFERENCES } from '../../domain/services/styleCatalog';
import { rateOutfit, type OutfitRating } from '../../domain/usecases/SuggestOutfits';
import type { StyleVariant } from './styleVariants';

export type SavedFilter = 'todos' | 'tuyos' | 'color' | 'estilo';

const FILTROS: readonly SavedFilter[] = ['todos', 'tuyos', 'color', 'estilo'];

/** El filtro que llega por la ruta: si no es uno de los de Guardados, todos. */
export const filtroDeRuta = (valor: unknown): SavedFilter => FILTROS.find((filtro) => filtro === valor) ?? 'todos';

export interface SavedOutfitView {
  saved: SavedOutfit;
  garments: Garment[];
  variant: StyleVariant;
  /** Las que no entran en `variant`, que lleva una por zona: el look de una foto puede tener dos capas arriba. */
  extras: Garment[];
  /** Uno por lugar. No cuentan para el match ni para saber si está completo. */
  accesorios: Garment[];
  title: string;
  origin: string; // "Por color", el nombre del estilo, "Look de …" o "Tuyo"
  /** Lo armó la persona en "Armá tu outfit": no lleva porcentaje y se puede editar. */
  propio: boolean;
  /** Calificación con las reglas actuales (coherencia y paleta); null si al look le falta arriba o abajo. */
  rating: OutfitRating | null;
  /** Por qué ya no combina con las reglas actuales; null si combina, si está incompleto o si es propio. Nunca se borra solo. */
  conflict: string | null;
}

/**
 * Arma lo que muestra Guardados. Una prenda borrada deja su zona vacía y el look queda incompleto;
 * devuelve null solo si no queda ninguna prenda para mostrar.
 * El match se recalcula con las reglas actuales del mazo (color, coherencia y paleta), sin tocar lo guardado: un look
 * guardado antes de una regla nueva que ahora la rompe queda marcado con `conflict`.
 */
export function savedOutfitView(saved: SavedOutfit, wardrobe: ReadonlyMap<string, Garment>): SavedOutfitView | null {
  if (!tienePrendaViva(saved, wardrobe)) return null;
  const garments = saved.garmentIds.flatMap((id) => wardrobe.get(id) ?? []);
  const inZone = (zone: BodyZone) => garments.find((item) => CATEGORY_ZONE[item.category] === zone) ?? null;
  const top = inZone('torso');
  const bottom = inZone('piernas');

  const shoe = inZone('pies');
  const { referente } = saved;
  const propio = esPropio(saved);
  const rating = top && bottom ? rateOutfit(top, bottom, shoe) : null;

  const styleName = STYLE_REFERENCES.find((reference) => reference.id === saved.styleId)?.name;
  return {
    saved,
    garments,
    extras: garments.filter((item) => item !== top && item !== bottom && item !== shoe),
    accesorios: accesoriosDelGuardado(saved, wardrobe),
    variant: {
      id: saved.id,
      top,
      bottom,
      shoe,
      // El de una foto tiene las que se veían en ella, y uno propio las que eligió la persona (puede ir sin calzado): están completos
      // si no se borró ninguna.
      complete: referente === undefined && !propio ? garments.length === 3 : garments.length === saved.garmentIds.length,
      // Sin arriba o abajo no hay coherencia que medir: queda solo el color, como antes.
      matchPercent: rating?.matchPercent ?? colorMatch(garments),
    },
    // Si solo queda el calzado, no hay arriba ni abajo para nombrar el look.
    title: saved.title ?? ([top, bottom].flatMap((item) => (item ? [item.name] : [])).join(' + ') || garments[0].name),
    origin: propio ? 'Tuyo' : referente === undefined ? (styleName ?? 'Por color') : `Look de ${referente}`,
    propio,
    rating,
    // El de una foto copia el look de otra persona, y uno propio lo eligió ella: nunca "dejaron" de combinar.
    conflict: referente === undefined && !propio ? (rating?.conflict ?? null) : null,
  };
}

export function matchesSavedFilter(view: SavedOutfitView, filter: SavedFilter): boolean {
  if (filter === 'todos') return true;
  if (filter === 'tuyos') return view.propio;
  if (view.propio) return false;
  if (filter === 'estilo') return view.saved.styleId !== null;
  return view.saved.styleId === null && view.saved.referente === undefined;
}

/**
 * Si sus prendas chocan, el aviso; null si no. Uno propio lo dice con las mismas palabras que se vieron al armarlo. El de una foto nunca
 * choca: es fiel a ella.
 */
export function avisoDelGuardado({ propio, conflict, variant: { top, bottom, shoe } }: SavedOutfitView): string | null {
  if (propio) return top && bottom ? leerCombinacion({ arriba: top, abajo: bottom, calzado: shoe }).aviso : null;
  return conflict ? `Ya no combina: ${conflict}.` : null;
}

/** Uno propio se explica con la misma línea que se vio al armarlo: nunca dice que es arriesgado ni que no combina. */
function explainPropio({ garments, variant: { complete, top, bottom, shoe } }: SavedOutfitView): OutfitExplanation {
  const explanation = explainOutfit(garments);
  if (!complete || !top || !bottom) {
    const falta = 'Borraste una de sus prendas. Con "Cambiar algo" lo completás.';
    return { ...explanation, ruleName: 'Incompleto', ruleText: falta, description: falta };
  }
  const { titulo, detalle } = leerCombinacion({ arriba: top, abajo: bottom, calzado: shoe });
  return { ...explanation, ruleName: titulo, ruleText: `${detalle}.`, description: detalle };
}

/** Lo que explica "Por qué combina". */
export function savedOutfitDetail(view: SavedOutfitView): Outfit {
  const { saved, garments, variant, title, rating, conflict } = view;
  const explanation = view.propio ? explainPropio(view) : explainOutfit(garments);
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
