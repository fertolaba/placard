import { CATEGORY_ZONE, type BodyZone, type Garment } from '../entities/Garment';
import type { Outfit } from '../entities/Outfit';
import type { FeedbackValue, OutfitFeedback } from '../entities/OutfitFeedback';
import type { SavedOutfit } from '../entities/SavedOutfit';
import type { StyleId } from '../entities/StyleReference';
import { evaluateOutfitCoherence, type OutfitCoherence } from './outfitCoherence';
import { colorRuleOf, type ColorRule } from './outfitExplanation';

/**
 * El mazo por color, "Por estilo", "¿Con qué la combino?" y "Mezclar" en "Armá tu outfit" aprenden de los swipes y de los outfits
 * armados a mano. El aprendizaje es un ajuste en puntos que se suma al match SOLO para elegir ideas: el "% match" que se muestra no
 * cambia. En el orden del mazo y de "Por estilo" manda ese match, y lo aprendido solo desempata (ver orderByMatch). Se aplica después
 * de los filtros duros de coherencia y paleta, así que un swipe nunca revive una idea descartada por esas reglas.
 *
 *   ajuste = min(MAX_PREFERENCE_BONUS, regla + estilo) − min(PAIR_PENALTY_CAP, pares)
 *   regla  = ±TASTE_CAP como tope de Σ peso × (PALETTE_RULE_LIKE_BONUS si se guardó, −PALETTE_RULE_DISLIKE_PENALTY si se descartó)
 *   estilo = lo mismo con el estilo en común (SHARED_STYLE_LIKE_BONUS / SHARED_STYLE_DISLIKE_PENALTY)
 *   pares  = Σ PAIR_DISLIKE_PENALTY × (descartes − guardados, con peso) de arriba+abajo y de abajo+calzado
 *   peso   = 0,5 ^ (días desde el swipe / FEEDBACK_HALF_LIFE_DAYS)
 *
 * Además, la combinación exacta descartada no vuelve por DISLIKE_EXCLUSION_DAYS. La variedad del mazo está en outfitDeck.
 *
 * Un outfit armado a mano cuenta como un guardado con el peso × PROPIO_WEIGHT, desde que la persona lo tiene; los topes son los
 * mismos. No se registra como evento: sale de la lista de Guardados cada vez (ver likesDePropios), así que borrarlo quita su efecto
 * y editarlo lo cambia. Es lo único que pasa los filtros duros, y solo esa combinación exacta: las parecidas, no. Contra un descarte
 * de la misma combinación manda lo último que hizo la persona.
 */

/** Una combinación exacta descartada no vuelve a aparecer por estos días. */
export const DISLIKE_EXCLUSION_DAYS = 14;
/** Vida media de un swipe: a los 30 días pesa la mitad; a los 60, un cuarto. */
export const FEEDBACK_HALF_LIFE_DAYS = 30;
/** Los swipes más viejos que esto no se leen: ya pesan menos de 2%. */
export const FEEDBACK_MEMORY_DAYS = 180;
/** Cuántos swipes recientes se leen como máximo. */
export const FEEDBACK_MAX_EVENTS = 1000;
/** Cuánto más pesa un outfit armado a mano que uno guardado con el corazón. */
export const PROPIO_WEIGHT = 2;

/** Puntos que resta cada descarte reciente de un par de prendas (arriba + abajo, abajo + calzado). */
export const PAIR_DISLIKE_PENALTY = 5;
/** Lo máximo que restan los pares, por más descartes que acumulen: la idea baja, pero nunca desaparece. */
export const PAIR_PENALTY_CAP = 15;

/** Puntos por cada idea guardada (o descartada) con la misma regla de paleta ("Color de acento", "Base neutra"…). */
export const PALETTE_RULE_LIKE_BONUS = 1;
export const PALETTE_RULE_DISLIKE_PENALTY = 1;
/** Puntos por cada idea guardada (o descartada) con el mismo estilo en común. */
export const SHARED_STYLE_LIKE_BONUS = 1;
export const SHARED_STYLE_DISLIKE_PENALTY = 1;
/** Tope de la regla de paleta y del estilo, cada uno, para arriba y para abajo: siempre es un ajuste leve. */
export const TASTE_CAP = 3;
/**
 * Lo máximo que el aprendizaje puede subir una idea al elegir. Es menos que el criterio de coherencia más chico (un calzado de
 * otro estilo resta 5 puntos de match; una formalidad de un nivel de distancia, 6): acomoda entre ideas parecidas, pero una más
 * coherente o con mejor color sigue adelante. Entre dos que repiten el color esas diferencias son la mitad, y sí puede darlas vuelta.
 */
export const MAX_PREFERENCE_BONUS = 4;

const DAY_MS = 24 * 60 * 60 * 1000;
const LOOK_ZONES: readonly BodyZone[] = ['torso', 'piernas', 'pies'];

/**
 * La clave estable de una combinación: los ids de sus prendas ordenados alfabéticamente (por código, sin depender del
 * idioma del teléfono) y unidos con "|", que no aparece en los ids. No depende del orden en que vengan las prendas ni de
 * su categoría; con o sin calzado son combinaciones distintas.
 */
export function outfitKey(garmentIds: readonly string[]): string {
  return [...garmentIds].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).join('|');
}

/** Los ids del look en orden arriba, abajo y calzado (sin calzado, dos). */
export function lookGarmentIds(garments: readonly Garment[]): string[] {
  return LOOK_ZONES.flatMap((zone) => {
    const garment = garments.find((item) => CATEGORY_ZONE[item.category] === zone);
    return garment ? [garment.id] : [];
  });
}

/** Los pares que se penalizan juntos: arriba + abajo y, si hay, abajo + calzado. Recibe los ids en orden arriba, abajo, calzado. */
function lookPairs([top, bottom, shoe]: readonly string[]): string[] {
  if (top === undefined || bottom === undefined) return [];
  return shoe === undefined ? [outfitKey([top, bottom])] : [outfitKey([top, bottom]), outfitKey([bottom, shoe])];
}

/** El evento de un swipe sobre una idea del mazo. */
export function feedbackFromOutfit(outfit: Outfit, value: FeedbackValue, id: string, createdAt: Date): OutfitFeedback {
  const garmentIds = lookGarmentIds(outfit.garments);
  return {
    id,
    outfitKey: outfitKey(garmentIds),
    garmentIds,
    paletteRule: outfit.explanation.rule,
    sharedStyleId: outfit.sharedStyleId ?? null,
    value,
    createdAt,
  };
}

function ageMs(createdAt: Date, now: Date): number {
  return Math.max(0, now.getTime() - createdAt.getTime()); // un reloj adelantado no da edades negativas
}

/** Las prendas de arriba, de abajo y de los pies de un look. */
const inZones = (garments: readonly Garment[]) => LOOK_ZONES.map((zone) => garments.find((garment) => CATEGORY_ZONE[garment.category] === zone));

/**
 * Los outfits armados a mano, leídos como guardados del mazo: la regla y el estilo salen de las prendas como están hoy. Si a uno le
 * falta una prenda (se borró, o ahora es de otra zona), no cuenta.
 */
export function likesDePropios(guardados: readonly SavedOutfit[], wardrobe: readonly Garment[]): OutfitFeedback[] {
  const byId = new Map(wardrobe.map((garment) => [garment.id, garment]));
  return guardados.flatMap(({ id, garmentIds, propioDesde }) => {
    if (propioDesde === undefined) return [];
    const garments = garmentIds.flatMap((garmentId) => byId.get(garmentId) ?? []);
    const [top, bottom, shoe] = inZones(garments);
    const look = [top, bottom, shoe].filter((garment) => garment !== undefined);
    if (!top || !bottom || look.length !== garmentIds.length) return [];
    const ids = look.map((garment) => garment.id);
    return {
      id,
      outfitKey: outfitKey(ids),
      garmentIds: ids,
      paletteRule: colorRuleOf(look),
      sharedStyleId: evaluateOutfitCoherence(top, bottom, shoe).sharedStyles[0] ?? null,
      value: 'like' as const,
      createdAt: new Date(propioDesde),
    };
  });
}

/** Cuánto pesa un swipe hoy: 1 recién hecho, la mitad cada FEEDBACK_HALF_LIFE_DAYS días. */
export function feedbackWeight(createdAt: Date, now: Date): number {
  const age = ageMs(createdAt, now);
  return Number.isFinite(age) ? 0.5 ** (age / DAY_MS / FEEDBACK_HALF_LIFE_DAYS) : 0;
}

/** Lo aprendido, listo para calificar ideas. */
export interface OutfitPreferences {
  excluded: ReadonlySet<string>; // claves de combinaciones exactas descartadas hace menos de DISLIKE_EXCLUSION_DAYS
  pairs: ReadonlyMap<string, number>; // clave del par → descartes menos guardados, con peso (puede ser negativo)
  rules: ReadonlyMap<ColorRule, number>; // regla de paleta → puntos netos, sin tope
  styles: ReadonlyMap<StyleId, number>; // estilo en común → puntos netos, sin tope
  /** Lo que la persona armó a mano: clave de arriba + abajo → los calzados con los que lo armó (null = sin calzado). */
  propios: ReadonlyMap<string, ReadonlySet<string | null>>;
}

const add = <K>(map: Map<K, number>, key: K, amount: number) => map.set(key, (map.get(key) ?? 0) + amount);

/**
 * Resume los swipes y los outfits armados a mano (ver likesDePropios). Los que pasaron FEEDBACK_MEMORY_DAYS o tienen una fecha inválida
 * no suman puntos. `now` entra como parámetro para poder probarlo.
 */
export function buildPreferences(events: readonly OutfitFeedback[], now: Date, propios: readonly OutfitFeedback[] = []): OutfitPreferences {
  const latest = new Map<string, OutfitFeedback>();
  const pairs = new Map<string, number>();
  const rules = new Map<ColorRule, number>();
  const styles = new Map<StyleId, number>();
  const learn = (event: OutfitFeedback, times: number) => {
    if (!(ageMs(event.createdAt, now) <= FEEDBACK_MEMORY_DAYS * DAY_MS)) return; // también descarta fechas inválidas
    const previous = latest.get(event.outfitKey);
    if (!previous || event.createdAt.getTime() > previous.createdAt.getTime()) latest.set(event.outfitKey, event);
    const weight = times * feedbackWeight(event.createdAt, now);
    const liked = event.value === 'like';
    for (const pair of lookPairs(event.garmentIds)) add(pairs, pair, liked ? -weight : weight);
    if (event.paletteRule) add(rules, event.paletteRule, weight * (liked ? PALETTE_RULE_LIKE_BONUS : -PALETTE_RULE_DISLIKE_PENALTY));
    if (event.sharedStyleId) add(styles, event.sharedStyleId, weight * (liked ? SHARED_STYLE_LIKE_BONUS : -SHARED_STYLE_DISLIKE_PENALTY));
  };
  for (const event of events) learn(event, 1);

  const handmade = new Map<string, Set<string | null>>();
  for (const propio of propios) {
    learn(propio, PROPIO_WEIGHT);
    const [top, bottom, shoe] = propio.garmentIds;
    const pair = outfitKey([top, bottom]);
    handmade.set(pair, (handmade.get(pair) ?? new Set()).add(shoe ?? null));
  }

  // Manda lo último que se hizo con cada combinación: si después se guardó o se armó a mano, ya no está excluida.
  const excluded = new Set<string>();
  for (const [key, event] of latest) {
    if (event.value === 'dislike' && ageMs(event.createdAt, now) < DISLIKE_EXCLUSION_DAYS * DAY_MS) excluded.add(key);
  }
  return { excluded, pairs, rules, styles, propios: handmade };
}

/** Sin swipes: no excluye ni mueve nada. */
export const NO_PREFERENCES: OutfitPreferences = buildPreferences([], new Date(0));

/** true = la combinación exacta se descartó hace menos de DISLIKE_EXCLUSION_DAYS días. */
export function isExcluded(preferences: OutfitPreferences, outfit: Pick<Outfit, 'garments'>): boolean {
  return preferences.excluded.has(outfitKey(lookGarmentIds(outfit.garments)));
}

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

/**
 * El ajuste por preferencias de una idea, en puntos: entre −(PAIR_PENALTY_CAP + 2 × TASTE_CAP) y MAX_PREFERENCE_BONUS.
 * Solo sirve para elegir y desempatar: nunca se suma al match que se muestra.
 */
export function preferenceAdjustment(
  preferences: OutfitPreferences,
  outfit: Pick<Outfit, 'garments' | 'sharedStyleId'> & { explanation: Pick<Outfit['explanation'], 'rule'> },
): number {
  const pairs = lookPairs(lookGarmentIds(outfit.garments)).reduce(
    (total, pair) => total + PAIR_DISLIKE_PENALTY * Math.max(0, preferences.pairs.get(pair) ?? 0),
    0,
  );
  const rule = clamp(preferences.rules.get(outfit.explanation.rule) ?? 0, TASTE_CAP);
  const style = outfit.sharedStyleId ? clamp(preferences.styles.get(outfit.sharedStyleId) ?? 0, TASTE_CAP) : 0;
  return Math.min(MAX_PREFERENCE_BONUS, rule + style) - Math.min(PAIR_PENALTY_CAP, pairs);
}

/**
 * Lo aprendido de un look, en puntos: la misma cuenta para el mazo y para "Por estilo". `coherence` es la del look completo: si ya se
 * calculó, no se repite.
 */
export function learnedPoints(preferences: OutfitPreferences, garments: readonly Garment[], coherence?: OutfitCoherence): number {
  if (preferences === NO_PREFERENCES) return 0;
  const [top, bottom, shoe] = inZones(garments);
  const look = coherence ?? (top && bottom ? evaluateOutfitCoherence(top, bottom, shoe) : null);
  return preferenceAdjustment(preferences, {
    garments: [...garments],
    sharedStyleId: look?.sharedStyles[0],
    explanation: { rule: colorRuleOf(garments) },
  });
}
