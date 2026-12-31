import { CATEGORY_ZONE, type Garment } from '../entities/Garment';
import type { Outfit } from '../entities/Outfit';
import type { GarmentRepository } from '../repositories/GarmentRepository';
import type { OutfitFeedbackRepository } from '../repositories/OutfitFeedbackRepository';
import type { SavedOutfitRepository } from '../repositories/SavedOutfitRepository';
import { evaluateOutfitCoherence, lookFormalityLabel, PENALTY_HEM_CHUNKY, type OutfitCoherence } from '../services/outfitCoherence';
import { arrangeDeck } from '../services/outfitDeck';
import { colorMatch, colorRuleOf, detailEchoes, explainOutfit } from '../services/outfitExplanation';
import { evaluatePalette, OFF_RULE_MAX_MATCH, type PaletteEvaluation } from '../services/outfitPalette';
import {
  buildPreferences,
  isExcluded,
  likesDePropios,
  NO_PREFERENCES,
  outfitKey,
  preferenceAdjustment,
  type OutfitPreferences,
} from '../services/outfitPreferences';
import { STYLE_REFERENCES } from '../services/styleCatalog';

/** Peso del color y de la coherencia de las prendas en el match final (suman 1). */
export const COLOR_WEIGHT = 0.5;
export const COHERENCE_WEIGHT = 0.5;
/** Por debajo de esta coherencia la idea no se propone, aunque el color sea perfecto. */
export const MIN_COHERENCE = 0.4;
/**
 * Lo que adelanta en el orden (no en el match) un calzado del color del arriba. Alcanza para ganarle a cualquiera neutro para la misma
 * ropa aunque tenga un defecto leve: ser de otro estilo (le saca 5 puntos al match) o de suela gruesa con un pantalón ajustado (7,5).
 * Con más que eso no adelanta nada: unas zapatillas de running rojas no le ganan a los mocasines por ir con una chomba roja.
 */
export const REPEATED_COLOR_LEAD = 9;
/** Un poco más si entre los dos también se repite un color secundario. */
export const REPEATED_DETAIL_LEAD = 1;
/** Lo máximo que el mazo espera los swipes (y lo guardado) antes de salir sin ese aprendizaje. */
export const FEEDBACK_READ_TIMEOUT_MS = 3000;

/** Match final de 0 a 100: solo llega a 100 si el color y la coherencia son perfectos. */
export function finalMatch(colorPercent: number, coherence: number): number {
  const value = COLOR_WEIGHT * Math.min(100, colorPercent) + COHERENCE_WEIGHT * 100 * coherence;
  return Math.floor(value + 1e-9); // el margen evita que 100 quede en 99 por el redondeo de los decimales
}

/** El título sale de los acentos del look, contando los secundarios vivos: "Rojo con neutros" incluye el rojo de unas zapatillas. El que se repite arriba y en los pies manda. */
export function describeLook(garments: Garment[], { groups, repeated }: PaletteEvaluation): Pick<Outfit, 'title' | 'summary'> {
  const summary = garments.map((garment) => garment.colorName).join(' + ');
  if (repeated) return { title: `${repeated.name} de arriba a abajo`, summary };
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

const lookOf = (top: Garment, bottom: Garment, shoe: Garment | null): Garment[] => (shoe ? [top, bottom, shoe] : [top, bottom]);

export function rateOutfit(
  top: Garment,
  bottom: Garment,
  shoe: Garment | null,
  coherence: OutfitCoherence = evaluateOutfitCoherence(top, bottom, shoe),
  palette: PaletteEvaluation = evaluatePalette(lookOf(top, bottom, shoe)),
): OutfitRating {
  const garments = lookOf(top, bottom, shoe);
  const match = finalMatch(colorMatch(garments), coherence.score);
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

/** Una idea válida y su puntaje para ordenar: el match, lo que adelanta por repetir el color y el ajuste por preferencias. */
interface RankedLook {
  garments: Garment[];
  rating: OutfitRating;
  rank: number; // el match que se muestra no cambia
}

export const isCoherent = ({ hardConflict, score }: OutfitCoherence) => !hardConflict && score >= MIN_COHERENCE;

/** Los filtros duros: true = las prendas no combinan (coherencia, o una paleta que no se sostiene) y el mazo no las propone. */
export const choca = ({ coherence, palette }: Pick<OutfitRating, 'coherence' | 'palette'>): boolean => !isCoherent(coherence) || palette.discard;

/**
 * null si las prendas chocan (salvo que la persona haya armado justo esa combinación: `propia`) o si la combinación se descartó hace
 * poco. `clothes` es la coherencia de la misma ropa sin calzado.
 */
function rankLook(
  top: Garment,
  bottom: Garment,
  shoe: Garment | null,
  clothes: OutfitCoherence,
  preferences: OutfitPreferences,
  propia: boolean,
): RankedLook | null {
  const coherence = shoe ? evaluateOutfitCoherence(top, bottom, shoe) : clothes;
  if (!propia && !isCoherent(coherence)) return null; // antes de mirar los colores: es más lento
  const garments = lookOf(top, bottom, shoe);
  const palette = evaluatePalette(garments);
  if ((!propia && choca({ coherence, palette })) || isExcluded(preferences, { garments })) return null;
  const rating = rateOutfit(top, bottom, shoe, coherence, palette);
  const learned =
    preferences === NO_PREFERENCES
      ? 0
      : preferenceAdjustment(preferences, { garments, sharedStyleId: coherence.sharedStyles[0], explanation: { rule: colorRuleOf(garments) } });
  const shoeFits = clothes.score - coherence.score <= PENALTY_HEM_CHUNKY + 1e-9; // el defecto leve más caro
  const { repeated } = palette;
  const repeatsDetail = repeated !== null && detailEchoes([repeated.top, repeated.shoe]).length > 0;
  const lead = repeated && shoeFits ? REPEATED_COLOR_LEAD + (repeatsDetail ? REPEATED_DETAIL_LEAD : 0) : 0;
  return { garments, rating, rank: rating.matchPercent + lead + learned };
}

/**
 * Las ideas de un arriba + abajo, una por cada calzado que va. Primero pasan los filtros duros: el aprendizaje solo ordena ideas
 * válidas. Si no va ninguno (por ejemplo, solo botas para un jogger, o el único se descartó hace poco), el par sale sin calzado,
 * como cuando no hay calzado cargado: así un descarte no lo hace perder. Una combinación que armó la persona sale además de esas, aunque
 * choque o vaya sin calzado, y no cambia cuáles salen.
 *
 * Las da de a una, para que "Mezclar" pueda cortar antes; null = probó una y no va.
 */
export function* looksFor(top: Garment, bottom: Garment, shoes: Iterable<Garment>, preferences: OutfitPreferences): Generator<RankedLook | null> {
  const clothes = evaluateOutfitCoherence(top, bottom);
  const clothesFit = isCoherent(clothes);
  const propios = preferences.propios.get(outfitKey([top.id, bottom.id]));
  const look = (shoe: Garment | null) => rankLook(top, bottom, shoe, clothes, preferences, propios?.has(shoe?.id ?? null) ?? false);

  if (propios?.has(null)) yield look(null);
  let someShoeFits = false;
  // Un calzado nunca mejora la ropa: si no va, solo queda probar los que eligió la persona.
  if (clothesFit || propios) {
    for (const shoe of shoes) {
      if (!clothesFit && !propios?.has(shoe.id)) continue;
      const withShoe = look(shoe);
      someShoeFits ||= withShoe !== null && !choca(withShoe.rating);
      yield withShoe;
    }
  }
  if (!someShoeFits && !propios?.has(null)) yield look(null);
}

function toOutfit({ garments, rating }: RankedLook): Outfit {
  const { coherence, palette, matchPercent, sharedStyle, lookFormality } = rating;
  const sharedStyleId = coherence.sharedStyles[0];
  const explanation = explainOutfit(garments);
  return {
    id: garments.map((item) => item.id).join('-'),
    garments,
    matchPercent,
    ...(sharedStyle ? { sharedStyle } : {}),
    ...(sharedStyleId ? { sharedStyleId } : {}),
    ...(lookFormality ? { lookFormality } : {}),
    ...describeLook(garments, palette),
    description: explanation.description,
    explanation,
  };
}

export class SuggestOutfits {
  /**
   * `feedback` son los swipes del mazo y `guardados`, de donde salen los outfits armados a mano (sin repositorios, el mazo no aprende).
   * `now` se puede fijar en las pruebas.
   */
  constructor(
    private readonly repository: GarmentRepository,
    private readonly feedback?: OutfitFeedbackRepository,
    private readonly now: () => Date = () => new Date(),
    private readonly guardados?: Pick<SavedOutfitRepository, 'getAll'>,
  ) {}

  /** Lo aprendido, para que "Mezclar" lo tenga en cuenta. Nunca falla: sin datos, NO_PREFERENCES. */
  async preferencias(): Promise<OutfitPreferences> {
    try {
      return (await this.read()).preferences;
    } catch {
      return NO_PREFERENCES; // no se pudieron leer las prendas
    }
  }

  /**
   * Arma looks con una prenda de torso (de "arriba" o un "top"), una de piernas (de "abajo" o una "pollera") y un
   * calzado. Descarta las que no combinan entre sí (corte, tipo, estilo, bocamanga con calzado y colores) y puntúa el
   * resto por el match final (mitad color, mitad coherencia), el color que se repite, lo que se guardó y descartó en el
   * mazo y lo que la persona armó a mano (ver outfitPreferences). Cuáles salen y en qué orden, para que haya variedad, lo decide outfitDeck.
   */
  async execute(limit = 5): Promise<Outfit[]> {
    const { garments, preferences } = await this.read();
    const tops = garments.filter((garment) => CATEGORY_ZONE[garment.category] === 'torso');
    const bottoms = garments.filter((garment) => CATEGORY_ZONE[garment.category] === 'piernas');
    const shoes = garments.filter((garment) => CATEGORY_ZONE[garment.category] === 'pies');
    if (tops.length === 0 || bottoms.length === 0) return [];

    const looks = tops.flatMap((top) => bottoms.flatMap((bottom) => [...looksFor(top, bottom, shoes, preferences)].filter((look) => look !== null)));
    // sort es estable: a igual puntaje y match, queda el orden de las prendas.
    looks.sort((a, b) => b.rank - a.rank || b.rating.matchPercent - a.rating.matchPercent);
    return arrangeDeck(looks, limit).map(toOutfit);
  }

  /** Las prendas y lo aprendido. */
  private async read(): Promise<{ garments: Garment[]; preferences: OutfitPreferences }> {
    const [garments, history, guardados] = await Promise.all([
      this.repository.getAll(),
      this.orNothing(async () => this.feedback?.listRecent()),
      this.orNothing(async () => this.guardados?.getAll()),
    ]);
    const propios = likesDePropios(guardados, garments);
    const preferences = history.length + propios.length > 0 ? buildPreferences(history, this.now(), propios) : NO_PREFERENCES;
    return { garments, preferences };
  }

  /**
   * Si no se puede leer algo de lo aprendido, o tarda más de FEEDBACK_READ_TIMEOUT_MS (red lenta), el mazo sale igual, sin
   * eso: lo que llegue tarde queda en memoria para la próxima carga.
   */
  private async orNothing<T>(leer: () => Promise<T[] | undefined>): Promise<T[]> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<T[]>((resolve) => {
      timer = setTimeout(() => resolve([]), FEEDBACK_READ_TIMEOUT_MS);
    });
    try {
      return (await Promise.race([leer(), timeout])) ?? [];
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }
}