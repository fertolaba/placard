import { CATEGORY_ZONE, type BodyZone, type Garment } from '../entities/Garment';
import type { Outfit } from '../entities/Outfit';
import type { FeedbackValue, OutfitFeedback } from '../entities/OutfitFeedback';
import type { StyleId } from '../entities/StyleReference';
import type { ColorRule } from './outfitExplanation';

/**
 * El mazo por color aprende de los swipes. El aprendizaje es un ajuste en puntos que se suma al match SOLO para ordenar
 * (y para elegir el calzado de cada arriba + abajo); el "% match" que se muestra no cambia. Se aplica después de los
 * filtros duros de coherencia y paleta, así que nunca revive una idea descartada por esas reglas.
 *
 *   ajuste = min(MAX_PREFERENCE_BONUS, regla + estilo) − min(PAIR_PENALTY_CAP, pares)
 *   regla  = ±TASTE_CAP como tope de Σ peso × (PALETTE_RULE_LIKE_BONUS si se guardó, −PALETTE_RULE_DISLIKE_PENALTY si se descartó)
 *   estilo = lo mismo con el estilo en común (SHARED_STYLE_LIKE_BONUS / SHARED_STYLE_DISLIKE_PENALTY)
 *   pares  = Σ PAIR_DISLIKE_PENALTY × (descartes − guardados, con peso) de arriba+abajo y de abajo+calzado
 *   peso   = 0,5 ^ (días desde el swipe / FEEDBACK_HALF_LIFE_DAYS)
 *
 * Además, la combinación exacta descartada no vuelve por DISLIKE_EXCLUSION_DAYS y nunca hay más de DIVERSITY_RUN ideas
 * seguidas con la misma prenda de arriba o de abajo.
 */

/** Una combinación exacta descartada no vuelve a aparecer por estos días. */
export const DISLIKE_EXCLUSION_DAYS = 14;
/** Vida media de un swipe: a los 30 días pesa la mitad; a los 60, un cuarto. */
export const FEEDBACK_HALF_LIFE_DAYS = 30;
/** Los swipes más viejos que esto no se leen: ya pesan menos de 2%. */
export const FEEDBACK_MEMORY_DAYS = 180;
/** Cuántos swipes recientes se leen como máximo. */
export const FEEDBACK_MAX_EVENTS = 1000;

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
 * Lo máximo que el aprendizaje puede subir una idea. Es menos que el criterio de coherencia más chico (un calzado de
 * otro estilo resta 5 puntos de match; una formalidad de un nivel de distancia, 6): desempata y acomoda entre ideas
 * parecidas, pero una idea más coherente o con mejor color sigue adelante.
 */
export const MAX_PREFERENCE_BONUS = 4;

/** Nunca más de esta cantidad de ideas seguidas con la misma prenda de arriba o de abajo. */
export const DIVERSITY_RUN = 2;

const DAY_MS = 24 * 60 * 60 * 1000;
const LOOK_ZONES: readonly BodyZone[] = ['torso', 'piernas', 'pies'];
/** Las zonas que cuentan para la diversidad: el calzado no, porque suele haber pocos y el mazo elige el mejor para cada par. */
const DIVERSITY_ZONES: readonly BodyZone[] = ['torso', 'piernas'];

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
}

const add = <K>(map: Map<K, number>, key: K, amount: number) => map.set(key, (map.get(key) ?? 0) + amount);

/** Resume los swipes. Los que pasaron FEEDBACK_MEMORY_DAYS no cuentan. `now` entra como parámetro para poder probarlo. */
export function buildPreferences(events: readonly OutfitFeedback[], now: Date): OutfitPreferences {
  const latest = new Map<string, OutfitFeedback>();
  const pairs = new Map<string, number>();
  const rules = new Map<ColorRule, number>();
  const styles = new Map<StyleId, number>();
  for (const event of events) {
    if (!(ageMs(event.createdAt, now) <= FEEDBACK_MEMORY_DAYS * DAY_MS)) continue; // también descarta fechas inválidas
    const previous = latest.get(event.outfitKey);
    if (!previous || event.createdAt.getTime() > previous.createdAt.getTime()) latest.set(event.outfitKey, event);
    const weight = feedbackWeight(event.createdAt, now);
    const liked = event.value === 'like';
    for (const pair of lookPairs(event.garmentIds)) add(pairs, pair, liked ? -weight : weight);
    if (event.paletteRule) add(rules, event.paletteRule, weight * (liked ? PALETTE_RULE_LIKE_BONUS : -PALETTE_RULE_DISLIKE_PENALTY));
    if (event.sharedStyleId) add(styles, event.sharedStyleId, weight * (liked ? SHARED_STYLE_LIKE_BONUS : -SHARED_STYLE_DISLIKE_PENALTY));
  }
  // Manda el último swipe de cada combinación: si después se guardó, ya no está excluida.
  const excluded = new Set<string>();
  for (const [key, event] of latest) {
    if (event.value === 'dislike' && ageMs(event.createdAt, now) < DISLIKE_EXCLUSION_DAYS * DAY_MS) excluded.add(key);
  }
  return { excluded, pairs, rules, styles };
}

/** Sin swipes: no excluye ni mueve nada. */
export const NO_PREFERENCES: OutfitPreferences = buildPreferences([], new Date(0));

/** true = la combinación exacta se descartó hace menos de DISLIKE_EXCLUSION_DAYS días. */
export function isExcluded(preferences: OutfitPreferences, outfit: Outfit): boolean {
  return preferences.excluded.has(outfitKey(lookGarmentIds(outfit.garments)));
}

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

/**
 * El ajuste por preferencias de una idea, en puntos: entre −(PAIR_PENALTY_CAP + 2 × TASTE_CAP) y MAX_PREFERENCE_BONUS.
 * Solo sirve para ordenar: nunca se suma al match que se muestra.
 */
export function preferenceAdjustment(preferences: OutfitPreferences, outfit: Outfit): number {
  const pairs = lookPairs(lookGarmentIds(outfit.garments)).reduce(
    (total, pair) => total + PAIR_DISLIKE_PENALTY * Math.max(0, preferences.pairs.get(pair) ?? 0),
    0,
  );
  const rule = clamp(preferences.rules.get(outfit.explanation.rule) ?? 0, TASTE_CAP);
  const style = outfit.sharedStyleId ? clamp(preferences.styles.get(outfit.sharedStyleId) ?? 0, TASTE_CAP) : 0;
  return Math.min(MAX_PREFERENCE_BONUS, rule + style) - Math.min(PAIR_PENALTY_CAP, pairs);
}

const garmentIn = (outfit: { garments: readonly Garment[] }, zone: BodyZone) =>
  outfit.garments.find((garment) => CATEGORY_ZONE[garment.category] === zone)?.id;

/** true = sumar esta idea dejaría más de `run` ideas seguidas con la misma prenda de arriba o de abajo. */
function breaksRun(shown: readonly { garments: readonly Garment[] }[], next: { garments: readonly Garment[] }, run: number): boolean {
  if (shown.length < run) return false;
  const recent = shown.slice(-run);
  return DIVERSITY_ZONES.some((zone) => {
    const id = garmentIn(next, zone);
    return id !== undefined && recent.every((outfit) => garmentIn(outfit, zone) === id);
  });
}

/**
 * Toma las ideas ya ordenadas y las reparte para que nunca haya más de `run` seguidas con la misma prenda de arriba
 * o de abajo: cuando la siguiente repetiría, adelanta la mejor que no repite. Así se cumple "no más de 2 seguidas con la
 * misma prenda principal" sea cual sea la principal del look. Si ninguna alcanza (por ejemplo, hay una sola prenda de
 * arriba), sigue el orden original. No saca ideas: solo cambia el orden y corta en `limit`.
 */
export function diversify<T extends { garments: readonly Garment[] }>(ranked: readonly T[], limit = ranked.length, run = DIVERSITY_RUN): T[] {
  const pending = [...ranked];
  const result: T[] = [];
  while (result.length < limit && pending.length > 0) {
    const index = pending.findIndex((outfit) => !breaksRun(result, outfit, run));
    result.push(pending.splice(Math.max(0, index), 1)[0]);
  }
  return result;
}
