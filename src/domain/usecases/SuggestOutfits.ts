import { CATEGORY_ZONE, type Garment } from '../entities/Garment';
import type { Outfit } from '../entities/Outfit';
import type { GarmentRepository } from '../repositories/GarmentRepository';
import type { OutfitFeedbackRepository } from '../repositories/OutfitFeedbackRepository';
import type { SavedOutfitRepository } from '../repositories/SavedOutfitRepository';
import { evaluateOutfitCoherence, lookFormalityLabel, PENALTY_HEM_CHUNKY, type OutfitCoherence } from '../services/outfitCoherence';
import { arrangeDeck, orderByMatch } from '../services/outfitDeck';
import { colorMatch, detailEchoes, explainOutfit } from '../services/outfitExplanation';
import { evaluatePalette, OFF_RULE_MAX_MATCH, type PaletteEvaluation } from '../services/outfitPalette';
import {
  buildPreferences,
  isExcluded,
  learnedPoints,
  likesDePropios,
  NO_PREFERENCES,
  outfitKey,
  type OutfitPreferences,
} from '../services/outfitPreferences';
import { STYLE_REFERENCES } from '../services/styleCatalog';

/** Peso del color y de la coherencia de las prendas en el match final (suman 1). */
export const COLOR_WEIGHT = 0.5;
export const COHERENCE_WEIGHT = 0.5;
/** Por debajo de esta coherencia la idea no se propone, aunque el color sea perfecto. */
export const MIN_COHERENCE = 0.4;
/** Cuánto de lo que le falta al match para llegar a 100 suma un calzado del color del arriba: la mitad, así 94 pasa a 97. */
export const REPEATED_COLOR_LIFT = 0.5;
/** Un punto más si entre los dos también se repite un detalle. */
export const REPEATED_DETAIL_BONUS = 1;
/** Lo máximo que el mazo espera los swipes (y lo guardado) antes de salir sin ese aprendizaje. */
export const FEEDBACK_READ_TIMEOUT_MS = 3000;

/** Match final de 0 a 100: solo llega a 100 si el color y la coherencia son perfectos. */
export function finalMatch(colorPercent: number, coherence: number): number {
  const value = COLOR_WEIGHT * Math.min(100, colorPercent) + COHERENCE_WEIGHT * 100 * coherence;
  return Math.floor(value + 1e-9); // el margen evita que 100 quede en 99 por el redondeo de los decimales
}

/** El match de un look que repite el color arriba y en los pies, a partir del que tendría sin contarlo. */
export function repeatedColorMatch(match: number, repeatsDetail: boolean): number {
  const lifted = Math.floor(match + REPEATED_COLOR_LIFT * (100 - match));
  return Math.min(100, lifted + (repeatsDetail ? REPEATED_DETAIL_BONUS : 0));
}

/** El título sale de los acentos del look, contando los secundarios vivos: "Rojo con neutros" incluye el rojo de unas zapatillas. El que se repite arriba y en los pies manda. */
export function describeLook(garments: Garment[], { groups, repeated }: PaletteEvaluation): Pick<Outfit, 'title' | 'summary'> {
  const summary = garments.map((garment) => garment.colorName).join(' + ');
  if (repeated) return { title: `${repeated.name} de arriba a abajo`, summary };
  if (groups.length === 0) return { title: 'Base neutra', summary };
  if (groups.length === 1) return { title: `${groups[0].color.name} con neutros`, summary };
  return { title: 'Combinación de colores', summary };
}

/** Cómo califican las reglas actuales un look, se proponga o no. Lo usan el mazo, "¿Con qué la combino?" y Guardados. */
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

/**
 * Si el calzado le va a la ropa, con un defecto leve como mucho: ser de otro estilo, o de suela gruesa con un pantalón ajustado (el más
 * caro). Unas zapatillas de running rojas con una chomba roja y un sastrero, no.
 */
const shoeFits = (coherence: OutfitCoherence, clothes: OutfitCoherence): boolean => clothes.score - coherence.score <= PENALTY_HEM_CHUNKY + 1e-9;

/** `clothes` es la coherencia de la misma ropa sin calzado: si ya se calculó, no se repite. */
export function rateOutfit(
  top: Garment,
  bottom: Garment,
  shoe: Garment | null,
  coherence: OutfitCoherence = evaluateOutfitCoherence(top, bottom, shoe),
  palette: PaletteEvaluation = evaluatePalette(lookOf(top, bottom, shoe)),
  clothes?: OutfitCoherence,
): OutfitRating {
  const garments = lookOf(top, bottom, shoe);
  const conflict = coherence.conflictReason ?? (palette.discard ? (palette.reasons[0] ?? 'Los colores chocan') : null);
  const { repeated, offRule } = palette;
  let match = finalMatch(colorMatch(garments), coherence.score);
  // Un look que choca no sube: su coherencia es 0 con cualquier calzado, y parecería que le va.
  if (repeated && conflict === null && shoeFits(coherence, clothes ?? evaluateOutfitCoherence(top, bottom))) {
    match = repeatedColorMatch(match, detailEchoes([repeated.top, repeated.shoe]).length > 0);
  }
  const sharedStyle = STYLE_REFERENCES.find((reference) => reference.id === coherence.sharedStyles[0])?.name;
  return {
    garments,
    coherence,
    palette,
    matchPercent: offRule ? Math.min(match, OFF_RULE_MAX_MATCH) : match,
    conflict,
    ...(sharedStyle ? { sharedStyle } : {}),
    lookFormality: lookFormalityLabel(garments),
  };
}

/** Una idea válida, lo que le suma (o le resta) lo aprendido y el puntaje con el que se la elige. */
export interface RankedLook {
  garments: Garment[];
  rating: OutfitRating;
  learned: number;
  rank: number; // el match más lo aprendido; el match que se muestra no cambia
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
  const rating = rateOutfit(top, bottom, shoe, coherence, palette, clothes);
  const learned = learnedPoints(preferences, garments, coherence);
  return { garments, rating, learned, rank: rating.matchPercent + learned };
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

export function toOutfit({ garments, rating }: Pick<RankedLook, 'garments' | 'rating'>): Outfit {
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
      return (await this.leer()).preferences;
    } catch {
      return NO_PREFERENCES; // no se pudieron leer las prendas
    }
  }

  /**
   * Arma looks con una prenda de torso (de "arriba" o un "top"), una de piernas (de "abajo" o una "pollera") y un
   * calzado. Descarta las que no combinan entre sí (corte, tipo, estilo, bocamanga con calzado y colores) y puntúa el
   * resto por el match final (mitad color, mitad coherencia, y lo que suma el color que se repite), lo que se guardó y descartó en el
   * mazo y lo que la persona armó a mano (ver outfitPreferences). Con ese puntaje y la variedad, outfitDeck elige cuáles salen;
   * después van de mayor a menor match.
   */
  async execute(limit = 5): Promise<Outfit[]> {
    return (await this.conLoAprendido(limit)).outfits;
  }

  /** Las ideas de execute y lo aprendido con lo que se armaron, de una sola lectura: "Por estilo" desempata con lo mismo que el mazo. */
  async conLoAprendido(limit: number): Promise<{ outfits: Outfit[]; preferences: OutfitPreferences }> {
    const { garments, preferences } = await this.leer();
    return { outfits: this.armar(garments, preferences, limit), preferences };
  }

  private armar(garments: readonly Garment[], preferences: OutfitPreferences, limit: number): Outfit[] {
    const tops = garments.filter((garment) => CATEGORY_ZONE[garment.category] === 'torso');
    const bottoms = garments.filter((garment) => CATEGORY_ZONE[garment.category] === 'piernas');
    const shoes = garments.filter((garment) => CATEGORY_ZONE[garment.category] === 'pies');
    if (tops.length === 0 || bottoms.length === 0) return [];

    const looks = tops.flatMap((top) => bottoms.flatMap((bottom) => [...looksFor(top, bottom, shoes, preferences)].filter((look) => look !== null)));
    // sort es estable: a igual puntaje y match, queda el orden de las prendas.
    looks.sort((a, b) => b.rank - a.rank || b.rating.matchPercent - a.rating.matchPercent);
    const deck = arrangeDeck(looks, limit);
    return orderByMatch(deck, ({ garments: worn, rating, learned }) => ({ garments: worn, match: rating.matchPercent, learned })).map(toOutfit);
  }

  /** Las prendas y lo aprendido: lo que usan el mazo y "¿Con qué la combino?". */
  async leer(): Promise<{ garments: Garment[]; preferences: OutfitPreferences }> {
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