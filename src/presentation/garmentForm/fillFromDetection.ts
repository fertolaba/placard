import type { Season } from '../../domain/entities/Season';
import type { Sex } from '../../domain/entities/Sex';
import type { GarmentTypeDetection } from '../../domain/services/CategoryDetector';
import { climaPorTela } from '../../domain/services/climaPorTela';
import { closestAllowedCategory, cutsFor } from '../../domain/services/garmentCatalog';
import type { GarmentColor } from '../../domain/services/garmentColors';
import { changeCategory, chooseMainColor, shownFormalidad, type DraftField, type GarmentDraft } from './garmentDraft';

/** Lo que se vio en la foto: el análisis de la IA (si lo hubo) y el color leído de los píxeles. */
export interface PhotoFindings {
  detection: GarmentTypeDetection | null;
  pixelColor: GarmentColor | null;
}

/** El principal de la IA mira solo la prenda, no el fondo; si coincide con el de los píxeles, va el tono exacto de la foto. */
export function detectedColorOf({ detection, pixelColor }: PhotoFindings): GarmentColor | null {
  const fromAi = detection?.dominantColor ?? null;
  return fromAi && pixelColor?.name !== fromAi.name ? fromAi : pixelColor;
}

/** Un dato sin completar. Clásica y camiseta de fútbol son sí o no: nunca están vacíos. */
export function isEmptyField(draft: GarmentDraft, field: DraftField): boolean {
  switch (field) {
    case 'sporty':
    case 'classic':
      return false;
    case 'formalidad':
      return shownFormalidad(draft) === undefined;
    case 'name':
      return draft.name.trim() === '';
    default: {
      const value = draft[field];
      return value === null || value === undefined || (Array.isArray(value) && value.length === 0);
    }
  }
}

/**
 * Las épocas que corresponden a lo que se vio en la foto. En una prenda de arriba, con la tela de la ficha: si la persona la corrigió,
 * el clima sale de esa. null = no se pudo deducir.
 */
export function climaPropuesto({ category, material }: GarmentDraft, detection: GarmentTypeDetection): readonly Season[] | null {
  const { sleeve: manga, grosor } = detection;
  const esDeArriba = category === 'arriba' || category === 'top';
  return manga && esDeArriba ? climaPorTela({ material: material ?? detection.material, grosor, manga }) : detection.seasons;
}

/**
 * Completa la ficha con lo que se vio en la foto, solo en los campos que `canFill` permite.
 * `filled` son los campos para los que la foto trajo un dato.
 */
export function fillFromDetection(
  draft: GarmentDraft,
  findings: PhotoFindings,
  sex: Sex | null,
  canFill: (field: DraftField) => boolean,
): { draft: GarmentDraft; filled: DraftField[] } {
  const { detection } = findings;
  const filled: DraftField[] = [];
  let next = draft;
  const fill = <K extends DraftField>(field: K, value: GarmentDraft[K] | null) => {
    if (value === null || value === undefined || !canFill(field)) return;
    next = { ...next, [field]: value };
    filled.push(field);
  };

  if (detection) {
    // Si la IA ve una categoría que el perfil no tiene (un top en un perfil masculino), va la de la misma parte del cuerpo.
    const category = closestAllowedCategory(detection.category, sex);
    if (category && canFill('category')) {
      next = changeCategory(next, category);
      filled.push('category');
    }
    // El modelo ("Nike SB Dunk Low") dice más que "Zapatillas". Si la persona cargó que es otra prenda, ya no vale.
    fill('name', next.category === 'calzado' && detection.modelo ? detection.modelo : detection.type);
    // El subtipo, el corte, el tipo de calzado y la camiseta de fútbol valen para la categoría que vio la IA.
    if (detection.category === next.category) {
      fill('subtipo', detection.subtipo);
      fill('corte', detection.cut && cutsFor(next.category, sex).includes(detection.cut) ? detection.cut : null);
      fill('calzadoTipo', detection.calzadoTipo);
      if (canFill('sporty')) next = { ...next, sporty: detection.sporty };
    }
    fill('material', next.category === 'accesorio' ? null : detection.material);
    fill('seasons', climaPropuesto(next, detection)); // después de la tela
    fill('estampado', detection.estampado);
    if (canFill('formalidad')) {
      fill('formalidad', detection.formalidad);
      // Lo que se muestra como Clásico siempre es clásico; una prenda casual también puede serlo (un sweater fino).
      if (canFill('classic') || next.formalidad === 'clasico') {
        next = { ...next, classic: detection.classic || next.formalidad === 'clasico' };
      }
    }
  }

  const color = detectedColorOf(findings);
  if (color && canFill('color')) {
    next = chooseMainColor(next, color);
    filled.push('color');
  }
  const secondary = detection?.secondaryColors.filter((item) => item.hex !== next.color?.hex) ?? [];
  if (secondary.length > 0) fill('secondaryColors', secondary);

  return { draft: next, filled };
}
