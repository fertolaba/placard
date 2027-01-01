import type { Combinacion } from '../../domain/services/armarOutfit';
import { choca, rateOutfit } from '../../domain/usecases/SuggestOutfits';

export const NO_COMBINAN = 'No combinan';

/** El mismo porcentaje que muestra Outfits. null = las prendas chocan: no se muestra un número. */
export function matchDe({ arriba, abajo, calzado }: Combinacion): number | null {
  const rating = rateOutfit(arriba, abajo, calzado);
  return choca(rating) ? null : rating.matchPercent;
}

export const textoDeMatch = (match: number | null): string => (match === null ? NO_COMBINAN : `${match}% match`);

/** De mayor a menor; las que chocan, al final. Si empatan, queda el orden en que venían. */
export const ordenarPorMatch = <T extends { match: number | null }>(opciones: readonly T[]): T[] =>
  [...opciones].sort((a, b) => (b.match ?? -1) - (a.match ?? -1));
