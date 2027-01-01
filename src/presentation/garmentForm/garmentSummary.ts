import { FORMALIDAD_LABELS } from '../../domain/entities/Formality';
import {
  CALZADO_TIPO_LABELS,
  estampadoTextsFor,
  MATERIAL_LABELS,
  SUBTIPO_LABELS,
  type EstampadoTexts,
  type Garment,
} from '../../domain/entities/Garment';
import { SEASONS } from '../../domain/entities/Season';
import { garmentFitsStyle } from '../../domain/services/garmentFitsSlot';
import { STYLE_REFERENCES } from '../../domain/services/styleCatalog';
import { CATEGORY_LABELS } from '../categoryUi';
import { SEASON_UI } from '../seasonUi';
import { shownFormalidad, type GarmentDraft } from './garmentDraft';

/** Las hojas de la ficha, en el orden de las filas. */
export const SHEET_IDS = ['colores', 'tipo', 'clima', 'estilo'] as const;
export type SheetId = (typeof SHEET_IDS)[number];

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const joinParts = (parts: readonly (string | null)[]) => parts.filter((part) => part !== null).join(' · ') || null;

/** "Streetwear, Y2K y Blokecore" */
export const joinList = (items: readonly string[], conjunction: 'y' | 'ni' = 'y'): string =>
  items.length > 1 ? `${items.slice(0, -1).join(', ')} ${conjunction} ${items[items.length - 1]}` : (items[0] ?? '');

/** Los textos del estampado (o "Diseño") según la categoría; sin categoría, los de ropa. */
export const estampadoTextsOf = (draft: GarmentDraft): EstampadoTexts => estampadoTextsFor(draft.category ?? 'arriba');

function colorsValue({ color, secondaryColors }: GarmentDraft): string | null {
  if (color === null) return null;
  return secondaryColors.length > 0 ? `${color.name} +${secondaryColors.length}` : color.name;
}

function typeValue({ category, corte, calzadoTipo, subtipo }: GarmentDraft): string | null {
  if (category === null) return null;
  if (category === 'accesorio') return subtipo ? SUBTIPO_LABELS[subtipo] : 'Accesorio';
  const detail = category === 'calzado' ? calzadoTipo && CALZADO_TIPO_LABELS[calzadoTipo] : corte && capitalize(corte);
  return joinParts([CATEGORY_LABELS[category], detail ?? null]);
}

function seasonsValue({ seasons }: GarmentDraft): string | null {
  if (seasons.length === SEASONS.length) return 'Todo el año';
  const labels = SEASONS.filter((season) => seasons.includes(season)).map((season) => SEASON_UI[season].label);
  return labels.length > 0 ? labels.join(', ') : null;
}

function styleValue(draft: GarmentDraft): string | null {
  const formalidad = shownFormalidad(draft);
  return joinParts([
    formalidad ? FORMALIDAD_LABELS[formalidad] : null,
    draft.estampado ? estampadoTextsOf(draft).labels[draft.estampado] : null,
  ]);
}

const VALUE_OF: Record<SheetId, (draft: GarmentDraft) => string | null> = {
  colores: colorsValue,
  tipo: typeValue,
  clima: seasonsValue,
  estilo: styleValue,
};

/** El valor de una fila del resumen; null = sin completar (la fila muestra "Elegir"). */
export const rowValue = (id: SheetId, draft: GarmentDraft): string | null => VALUE_OF[id](draft);

/** Lo mismo, dentro de la hoja: en Tipo suma qué prenda es exactamente y la tela, que en la fila no están. */
export function sheetValue(id: SheetId, draft: GarmentDraft, conDetalle: boolean): string | null {
  if (id !== 'tipo' || !conDetalle || draft.category === 'accesorio') return rowValue(id, draft);
  const { subtipo, material } = draft;
  return joinParts([typeValue(draft), subtipo ? SUBTIPO_LABELS[subtipo] : null, material ? MATERIAL_LABELS[material] : null]);
}

/** La prenda como quedaría guardada, para pasarla por las reglas de estilo; null si falta el tipo o el color. */
function previewGarment(draft: GarmentDraft): Garment | null {
  if (draft.category === null || draft.color === null) return null;
  return {
    id: 'preview',
    name: draft.name,
    category: draft.category,
    colorHex: draft.color.hex,
    colorName: draft.color.name,
    secondaryColors: [...draft.secondaryColors],
    seasons: [...draft.seasons],
    corte: draft.corte,
    calzadoTipo: draft.calzadoTipo,
    estampado: draft.estampado,
    formalidad: shownFormalidad(draft),
    subtipo: draft.subtipo,
    material: draft.material,
    sporty: draft.sporty,
    classic: draft.classic,
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
  };
}

/** "Entra en Streetwear, Y2K y Blokecore", con las mismas reglas que Outfits; null si no entra en ninguno. */
export function stylesLine(draft: GarmentDraft): string | null {
  const garment = previewGarment(draft);
  if (!garment) return null;
  const names = STYLE_REFERENCES.filter((reference) => garmentFitsStyle(reference, garment)).map((reference) => reference.name);
  return names.length > 0 ? `Entra en ${joinList(names)}` : null;
}
