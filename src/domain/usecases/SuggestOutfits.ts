import { CATEGORY_ZONE, type Garment } from '../entities/Garment';
import type { Outfit } from '../entities/Outfit';
import type { OutfitFeedback } from '../entities/OutfitFeedback';
import type { GarmentRepository } from '../repositories/GarmentRepository';
import type { OutfitFeedbackRepository } from '../repositories/OutfitFeedbackRepository';
import { scoreOutfit } from '../services/colorHarmony';
import { evaluateOutfitCoherence, lookFormalityLabel, type OutfitCoherence } from '../services/outfitCoherence';
import { echoBonus, explainOutfit } from '../services/outfitExplanation';
import { evaluatePalette, OFF_RULE_MAX_MATCH, paletteHexes, type AccentGroup, type PaletteEvaluation } from '../services/outfitPalette';
import {
  buildPreferences,
  diversify,
  isExcluded,
  NO_PREFERENCES,
  preferenceAdjustment,
  type OutfitPreferences,
} from '../services/outfitPreferences';
import { STYLE_REFERENCES } from '../services/styleCatalog';

/** Peso del color y de la coherencia de las prendas en el match final (suman 1). */
export const COLOR_WEIGHT = 0.5;
export const COHERENCE_WEIGHT = 0.5;
/** Por debajo de esta coherencia la idea no se propone, aunque el color sea perfecto. */
export const MIN_COHERENCE = 0.4;
/** Lo máximo que el mazo espera los swipes guardados antes de salir sin aprendizaje. */
export const FEEDBACK_READ_TIMEOUT_MS = 3000;

/** Match final de 0 a 100: solo llega a 100 si el color y la coherencia son perfectos. */
export function finalMatch(colorPercent: number, coherence: number): number {
  const value = COLOR_WEIGHT * Math.min(100, colorPercent) + COHERENCE_WEIGHT * 100 * coherence;
  return Math.floor(value + 1e-9); // el margen evita que 100 quede en 99 por el redondeo de los decimales
}

/** El título sale de los acentos del look, contando los secundarios vivos: "Rojo con neutros" incluye el rojo de unas zapatillas. */
function describe(garments: Garment[], groups: readonly AccentGroup[]): Pick<Outfit, 'title' | 'summary'> {
  const summary = garments.map((garment) => garment.colorName).join(' + ');
  if (groups.length === 0) return { title: 'Base neutra', summary };
  if (groups.length === 1) return { title: `${groups[0].color.name} con neutros`, summary };
  return { title: 'Combinación de colores', summary };
}

/** Cómo califican las reglas actuales un look, se proponga o no. Lo usan el mazo y Guardados. */
export interface OutfitRating {
  garments: Garment[];
  coherence: OutfitCoherence;
  palette: PaletteEvaluation;
  matchPercent: number;
  /** El motivo por el que no combina (formalidad, bocamanga, paleta…); null si no hay conflicto duro. */
  conflict: string | null;
  sharedStyle?: string; // el nombre del estilo en común ("Streetwear")
  lookFormality: string | null; // "Look casual", "Look clásico con toques casuales"
}

export function rateOutfit(top: Garment, bottom: Garment, shoe: Garment | null): OutfitRating {
  const coherence = evaluateOutfitCoherence(top, bottom, shoe);
  const garments = shoe ? [top, bottom, shoe] : [top, bottom];
  const palette = evaluatePalette(garments);
  // El color sale de los principales y de los secundarios vivos; los detalles que se repiten entre prendas suman un poco.
  const colorPercent = scoreOutfit(paletteHexes(garments)) + echoBonus(garments);
  const match = finalMatch(colorPercent, coherence.score);
  const sharedStyle = STYLE_REFERENCES.find((reference) => reference.id === coherence.sharedStyles[0])?.name;
  return {
    garments,
    coherence,
    palette,
    matchPercent: palette.offRule ? Math.min(match, OFF_RULE_MAX_MATCH) : match,
    conflict: coherence.conflictReason ?? (palette.discard ? (palette.reasons[0] ?? 'Los colores chocan') : null),
    ...(sharedStyle ? { sharedStyle } : {}),
    lookFormality: lookFormalityLabel(garments),
  };
}

/** La idea con estas prendas, o null si no combinan (coherencia, o una paleta que no se sostiene con los secundarios). */
function buildOutfit(top: Garment, bottom: Garment, shoe: Garment | null): Outfit | null {
  const rating = rateOutfit(top, bottom, shoe);
  const { coherence, palette, garments: items } = rating;
  if (coherence.hardConflict || coherence.score < MIN_COHERENCE || palette.discard) return null;
  const explanation = explainOutfit(items);
  const sharedStyleId = coherence.sharedStyles[0];
  return {
    id: items.map((item) => item.id).join('-'),
    garments: items,
    matchPercent: rating.matchPercent,
    ...(rating.sharedStyle ? { sharedStyle: rating.sharedStyle } : {}),
    ...(sharedStyleId ? { sharedStyleId } : {}),
    ...(rating.lookFormality ? { lookFormality: rating.lookFormality } : {}),
    ...describe(items, palette.groups),
    description: explanation.description,
    explanation,
  };
}

/** Una idea válida y su puntaje para ordenar: el match más el ajuste por preferencias (el match mostrado no cambia). */
interface RankedOutfit {
  outfit: Outfit;
  rank: number;
}

function ranked(outfit: Outfit, preferences: OutfitPreferences): RankedOutfit {
  return { outfit, rank: outfit.matchPercent + preferenceAdjustment(preferences, outfit) };
}

const ahead = (a: RankedOutfit, b: RankedOutfit) => a.rank > b.rank || (a.rank === b.rank && a.outfit.matchPercent > b.outfit.matchPercent);

/**
 * La idea de un arriba + abajo, con el calzado que mejor puntúa (match y preferencias; a igualdad, el primero).
 * Primero pasan los filtros duros (buildOutfit): el aprendizaje solo elige entre ideas válidas. Si la combinación
 * exacta con el mejor calzado se descartó hace poco, se prueba el siguiente calzado válido; si no queda ninguno
 * (o ningún calzado va, por ejemplo solo botas para un jogger), la idea sale sin calzado, como cuando no hay calzado
 * cargado. Así un descarte no hace perder el par arriba + abajo.
 */
function bestLook(top: Garment, bottom: Garment, shoes: readonly Garment[], preferences: OutfitPreferences): RankedOutfit | null {
  let best: RankedOutfit | null = null;
  for (const shoe of shoes) {
    const outfit = buildOutfit(top, bottom, shoe);
    if (!outfit || isExcluded(preferences, outfit)) continue;
    const candidate = ranked(outfit, preferences);
    if (!best || ahead(candidate, best)) best = candidate;
  }
  if (best) return best;
  const bare = buildOutfit(top, bottom, null);
  return bare && !isExcluded(preferences, bare) ? ranked(bare, preferences) : null;
}

export class SuggestOutfits {
  /**
   * `feedback` son los swipes del mazo (sin repositorio, el mazo no aprende). `now` se puede fijar en las pruebas.
   */
  constructor(
    private readonly repository: GarmentRepository,
    private readonly feedback?: OutfitFeedbackRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /**
   * Arma looks con una prenda de torso (de "arriba" o un "top"), una de piernas (de "abajo" o una "pollera")
   * y el calzado que mejor puntúa para ese par. Descarta las que no combinan entre sí (corte, tipo, estilo y
   * bocamanga con calzado) y ordena el resto por el match final: mitad color, mitad coherencia, más el ajuste por lo
   * que se guardó y descartó en el mazo (ver outfitPreferences). Nunca más de DIVERSITY_RUN ideas seguidas con la misma
   * prenda de arriba o de abajo.
   */
  async execute(limit = 5): Promise<Outfit[]> {
    const [garments, history] = await Promise.all([this.repository.getAll(), this.recentFeedback()]);
    const tops = garments.filter((garment) => CATEGORY_ZONE[garment.category] === 'torso');
    const bottoms = garments.filter((garment) => CATEGORY_ZONE[garment.category] === 'piernas');
    const shoes = garments.filter((garment) => CATEGORY_ZONE[garment.category] === 'pies');
    if (tops.length === 0 || bottoms.length === 0) return [];

    const preferences = history.length > 0 ? buildPreferences(history, this.now()) : NO_PREFERENCES;
    const looks: RankedOutfit[] = [];
    for (const top of tops) {
      for (const bottom of bottoms) {
        const look = bestLook(top, bottom, shoes, preferences);
        if (look) looks.push(look);
      }
    }
    // sort es estable: a igual puntaje y match, queda el orden de las prendas.
    looks.sort((a, b) => b.rank - a.rank || b.outfit.matchPercent - a.outfit.matchPercent);
    return diversify(
      looks.map((look) => look.outfit),
      limit,
    );
  }

  /**
   * Si no se pueden leer los swipes, o tardan más de FEEDBACK_READ_TIMEOUT_MS (red lenta), el mazo sale igual, sin
   * aprendizaje: lo que llegue tarde queda en memoria para la próxima carga.
   */
  private async recentFeedback(): Promise<OutfitFeedback[]> {
    if (!this.feedback) return [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<OutfitFeedback[]>((resolve) => {
      timer = setTimeout(() => resolve([]), FEEDBACK_READ_TIMEOUT_MS);
    });
    try {
      return await Promise.race([this.feedback.listRecent(), timeout]);
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }
}