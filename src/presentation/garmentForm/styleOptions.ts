import type { Formalidad } from '../../domain/entities/Formality';
import { CATEGORY_ZONE, type BodyZone, type Estampado } from '../../domain/entities/Garment';
import { excludesEstampado } from '../../domain/services/garmentFitsSlot';
import { STYLE_REFERENCES } from '../../domain/services/styleCatalog';
import type { GarmentDraft } from './garmentDraft';
import { joinList } from './garmentSummary';

/** Van por parte del cuerpo: un top usa los de "arriba" y una pollera los de "abajo". */
const FORMALIDAD_EXAMPLES: Record<BodyZone, Record<Formalidad, string>> = {
  torso: { clasico: 'Camisa, chomba', casual: 'Remera, buzo', deportivo: 'Tech, camiseta' },
  piernas: { clasico: 'Sastrero, chino', casual: 'Jean, cargo', deportivo: 'Jogger, short' },
  pies: { clasico: 'Mocasín, zapato', casual: 'Dunk, Samba', deportivo: 'Running, gym' },
  accesorio: { clasico: 'Cartera, lentes', casual: 'Gorra, piluso', deportivo: 'De entrenar' },
};

/** Los ejemplos de cada formalidad según la categoría; sin categoría, los de "arriba". */
export const formalidadExamplesOf = (draft: GarmentDraft): Record<Formalidad, string> =>
  FORMALIDAD_EXAMPLES[CATEGORY_ZONE[draft.category ?? 'arriba']];

/** "No aparece en Old Money ni Techwear", según el catálogo; null si ningún estilo deja afuera ese estampado. */
export function excludedStylesLine(estampado: Estampado | undefined): string | null {
  if (estampado === undefined) return null;
  const names = STYLE_REFERENCES.filter((reference) => excludesEstampado(reference, estampado)).map((reference) => reference.name);
  return names.length > 0 ? `No aparece en ${joinList(names, 'ni')}` : null;
}
