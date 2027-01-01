import { CATEGORY_ZONE, type ZonaDeLook, type Garment } from '../../domain/entities/Garment';
import type { StyleReference } from '../../domain/entities/StyleReference';
import { garmentFitsStyle } from '../../domain/services/garmentFitsSlot';
import { orderByMatch } from '../../domain/services/outfitDeck';
import { colorMatch } from '../../domain/services/outfitExplanation';
import { learnedPoints, NO_PREFERENCES, type OutfitPreferences } from '../../domain/services/outfitPreferences';
import { principalScore, sortByPrincipal } from '../../domain/services/styleAffinity';
import { STYLE_REFERENCES } from '../../domain/services/styleCatalog';

export const STYLE_ZONES: readonly ZonaDeLook[] = ['torso', 'piernas', 'pies'];
export const ZONE_LABELS: Record<ZonaDeLook, string> = { torso: 'Arriba', piernas: 'Abajo', pies: 'Calzado' };

const MAX_VARIANTS = 60;
const MAX_EVALUATED = 2000; // tope de combinaciones a puntuar: un placard enorme no traba la pantalla

export interface StyleCoverage {
  reference: StyleReference;
  garments: Garment[]; // prendas del placard que encajan en alguna pieza del estilo
  byZone: Record<ZonaDeLook, Garment[]>; // cada zona, de más a menos protagonista en este estilo
  missingZones: ZonaDeLook[];
  coveredCount: number; // de 3
  combinations: number; // arriba x abajo x calzado, contando un hueco cuando falta un tipo
  complete: boolean;
}

export interface StyleVariant {
  id: string;
  top: Garment | null;
  bottom: Garment | null;
  shoe: Garment | null;
  complete: boolean;
  matchPercent: number;
}

export function styleCoverage(
  reference: StyleReference,
  wardrobe: readonly Garment[],
  references: readonly StyleReference[] = STYLE_REFERENCES,
): StyleCoverage {
  const garments = wardrobe.filter((garment) => garmentFitsStyle(reference, garment));
  const byZone: Record<ZonaDeLook, Garment[]> = { torso: [], piernas: [], pies: [] };
  for (const garment of sortByPrincipal(garments, reference, references)) {
    const zone = CATEGORY_ZONE[garment.category];
    if (zone !== 'accesorio') byZone[zone].push(garment);
  }

  const missingZones = STYLE_ZONES.filter((zone) => byZone[zone].length === 0);
  return {
    reference,
    garments,
    byZone,
    missingZones,
    coveredCount: STYLE_ZONES.length - missingZones.length,
    combinations: garments.length === 0 ? 0 : STYLE_ZONES.reduce((total, zone) => total * Math.max(1, byZone[zone].length), 1),
    complete: missingZones.length === 0,
  };
}

/** Fuera de un estilo (el resumen del placard en Perfil): la primera con foto o, si ninguna tiene, la primera. */
export function representativeGarment(items: readonly Garment[]): Garment | null {
  return items.find((item) => item.imageUri !== null) ?? items[0] ?? null;
}

/** La protagonista de cada zona en el estilo. */
export function zoneGarments({ byZone }: StyleCoverage): Record<ZonaDeLook, Garment | null> {
  return { torso: byZone.torso[0] ?? null, piernas: byZone.piernas[0] ?? null, pies: byZone.pies[0] ?? null };
}

/** Recorta la lista más larga hasta que el producto entre en el tope; se van primero las menos protagonistas. */
function boundedOptions({ byZone }: StyleCoverage): (Garment | null)[][] {
  const options: (Garment | null)[][] = STYLE_ZONES.map((zone) => (byZone[zone].length > 0 ? [...byZone[zone]] : [null]));
  const product = () => options.reduce((total, list) => total * list.length, 1);
  while (product() > MAX_EVALUATED) {
    options.reduce((longest, list) => (list.length > longest.length ? list : longest)).pop();
  }
  return options;
}

const garmentsOf = ({ top, bottom, shoe }: StyleVariant): Garment[] => [top, bottom, shoe].filter((item) => item !== null);

/**
 * Las combinaciones del estilo. Entran hasta `limit`: las completas, después las de prendas más protagonistas y, a igual suma, las de
 * mejor puntaje de color (el mismo de SuggestOutfits). Se muestran en el mismo orden que el mazo (ver orderByMatch): de mayor a menor
 * match y, si empatan, según lo aprendido, sin repetir prendas pegadas y las más protagonistas primero.
 */
export function buildStyleVariants(
  coverage: StyleCoverage,
  preferences: OutfitPreferences = NO_PREFERENCES,
  limit = MAX_VARIANTS,
  references: readonly StyleReference[] = STYLE_REFERENCES,
): StyleVariant[] {
  if (coverage.garments.length === 0) return [];
  const [tops, bottoms, shoes] = boundedOptions(coverage);
  const scores = new Map(coverage.garments.map((garment) => [garment.id, principalScore(garment, coverage.reference, references) ?? 0]));
  const principalSum = (variant: StyleVariant) => garmentsOf(variant).reduce((total, item) => total + (scores.get(item.id) ?? 0), 0);
  const variants: StyleVariant[] = [];
  for (const top of tops) {
    for (const bottom of bottoms) {
      for (const shoe of shoes) {
        const items = [top, bottom, shoe].filter((item): item is Garment => item !== null);
        variants.push({
          id: items.map((item) => item.id).join('-'), // igual que SuggestOutfits: guardar un look lo marca en los dos lados
          top,
          bottom,
          shoe,
          complete: items.length === STYLE_ZONES.length,
          matchPercent: colorMatch(items),
        });
      }
    }
  }
  const shown = variants
    .sort(
      (a, b) =>
        Number(b.complete) - Number(a.complete) || principalSum(b) - principalSum(a) || b.matchPercent - a.matchPercent,
    )
    .slice(0, limit);
  return orderByMatch(shown, (variant) => {
    const garments = garmentsOf(variant);
    return { garments, match: variant.matchPercent, learned: learnedPoints(preferences, garments) };
  });
}
