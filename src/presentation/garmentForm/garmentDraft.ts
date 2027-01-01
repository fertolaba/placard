import type { Formalidad } from '../../domain/entities/Formality';
import {
  esCategoriaDeRopa,
  GARMENT_CUTS,
  isSubtipoDe,
  MAX_SECONDARY_COLORS,
  type CalzadoTipo,
  type ColorSecundario,
  type Estampado,
  type Garment,
  type GarmentCategory,
  type Material,
  type Subtipo,
} from '../../domain/entities/Garment';
import { SEASONS, type Season } from '../../domain/entities/Season';
import type { GarmentColor } from '../../domain/services/garmentColors';
import type { GarmentEdit } from '../../domain/usecases/UpdateGarment';

/** Lo que edita la ficha. null, undefined o una lista vacía = dato sin completar. */
export interface GarmentDraft {
  name: string;
  category: GarmentCategory | null;
  subtipo: Subtipo | undefined; // qué prenda es exactamente, dentro de su categoría
  material: Material | undefined;
  corte: string | undefined;
  calzadoTipo: CalzadoTipo | undefined;
  sporty: boolean; // camiseta de fútbol
  color: GarmentColor | null;
  secondaryColors: readonly ColorSecundario[]; // la zona de cada uno viaja, pero no se muestra ni se edita
  seasons: readonly Season[];
  formalidad: Formalidad | undefined;
  classic: boolean; // no se muestra: lo maneja la formalidad (ver chooseFormalidad)
  estampado: Estampado | undefined;
}

export type DraftField = keyof GarmentDraft;

export interface GarmentFormInitial {
  name: string;
  category: GarmentCategory;
  colorHex: string;
  colorName: string;
  secondaryColors: ColorSecundario[];
  seasons: Season[];
  corte?: string;
  calzadoTipo?: CalzadoTipo;
  estampado?: Estampado;
  formalidad?: Formalidad;
  subtipo?: Subtipo;
  material?: Material;
  sporty: boolean;
  classic: boolean;
}

/** Cómo arranca la ficha de una prenda guardada. */
export const initialOf = (garment: Garment): GarmentFormInitial => ({
  name: garment.name,
  category: garment.category,
  colorHex: garment.colorHex,
  colorName: garment.colorName,
  secondaryColors: garment.secondaryColors,
  seasons: garment.seasons,
  sporty: garment.sporty,
  classic: garment.classic,
  corte: garment.corte,
  calzadoTipo: garment.calzadoTipo,
  estampado: garment.estampado,
  formalidad: garment.formalidad,
  subtipo: garment.subtipo,
  material: garment.material,
});

export interface GarmentFormValues {
  name: string;
  category: GarmentCategory;
  seasons: Season[];
  corte?: string;
  calzadoTipo?: CalzadoTipo; // solo calzado
  estampado?: Estampado;
  formalidad?: Formalidad;
  subtipo?: Subtipo;
  material?: Material;
  sporty: boolean;
  classic: boolean;
  color: GarmentColor;
  secondaryColors: ColorSecundario[];
  newPhotoUri: string | null; // null = no se eligió una foto nueva
  espejada: boolean; // la foto nueva va al revés de como se sacó: lo completa guardarConFoto
}

export const EMPTY_DRAFT: GarmentDraft = {
  name: '',
  category: null,
  subtipo: undefined,
  material: undefined,
  corte: undefined,
  calzadoTipo: undefined,
  sporty: false,
  color: null,
  secondaryColors: [],
  seasons: [],
  formalidad: undefined,
  classic: false,
  estampado: undefined,
};

export const DRAFT_FIELDS = Object.keys(EMPTY_DRAFT) as DraftField[];

/**
 * Los datos que se ven en la ficha. Sin las columnas de `subtipo` y `material` en la base, esos dos no se muestran, no se nombran
 * ni cuentan como un cambio sin guardar.
 */
export const shownFields = (conDetalle: boolean): readonly DraftField[] =>
  conDetalle ? DRAFT_FIELDS : DRAFT_FIELDS.filter((field) => field !== 'subtipo' && field !== 'material');

export function draftFrom(initial: GarmentFormInitial): GarmentDraft {
  return {
    name: initial.name,
    category: initial.category,
    subtipo: initial.subtipo,
    material: initial.material,
    corte: initial.corte,
    calzadoTipo: initial.calzadoTipo,
    sporty: initial.sporty,
    color: { name: initial.colorName, hex: initial.colorHex },
    secondaryColors: initial.secondaryColors,
    seasons: initial.seasons,
    formalidad: initial.formalidad,
    classic: initial.classic,
    estampado: initial.estampado,
  };
}

/** Cambia la categoría y limpia lo que ya no le corresponde: el subtipo, el corte, el tipo de calzado, la camiseta de fútbol y la tela de un
 * accesorio. Un accesorio es de todo el año, salvo que ya se haya elegido otra cosa. */
export function changeCategory(draft: GarmentDraft, category: GarmentCategory): GarmentDraft {
  if (category === draft.category) return draft;
  return {
    ...draft,
    category,
    subtipo: isSubtipoDe(category, draft.subtipo) ? draft.subtipo : undefined,
    material: esCategoriaDeRopa(category) ? draft.material : undefined,
    seasons: !esCategoriaDeRopa(category) && draft.seasons.length === 0 ? SEASONS : draft.seasons,
    corte: draft.corte !== undefined && GARMENT_CUTS[category].includes(draft.corte) ? draft.corte : undefined,
    calzadoTipo: category === 'calzado' ? draft.calzadoTipo : undefined,
    sporty: category === 'arriba' && draft.sporty,
  };
}

/** La formalidad que se muestra: una prenda vieja marcada como clásica y sin formalidad guardada es Clásico. */
export const shownFormalidad = (draft: GarmentDraft): Formalidad | undefined =>
  draft.formalidad ?? (draft.classic ? 'clasico' : undefined);

/** Elegir la formalidad también decide si la prenda es clásica: ya no hay un interruptor aparte. */
export const chooseFormalidad = (draft: GarmentDraft, formalidad: Formalidad): GarmentDraft => ({
  ...draft,
  formalidad,
  classic: formalidad === 'clasico',
});

const without = (colors: readonly ColorSecundario[], hex: string) => colors.filter((item) => item.hex !== hex);

/** El principal nunca se repite entre los detalles: si estaba ahí, sale. */
export const chooseMainColor = (draft: GarmentDraft, color: GarmentColor): GarmentDraft => ({
  ...draft,
  color,
  secondaryColors: without(draft.secondaryColors, color.hex),
});

/** Agrega (sin zona: no se sabe) o quita un color de detalle; con MAX_SECONDARY_COLORS elegidos no se agregan más. */
export function toggleSecondaryColor(draft: GarmentDraft, { name, hex }: GarmentColor): GarmentDraft {
  const { secondaryColors } = draft;
  if (secondaryColors.some((item) => item.hex === hex)) {
    return { ...draft, secondaryColors: without(secondaryColors, hex) };
  }
  if (secondaryColors.length >= MAX_SECONDARY_COLORS || hex === draft.color?.hex) return draft;
  return { ...draft, secondaryColors: [...secondaryColors, { name, hex }] };
}

const isColor = (value: unknown): value is GarmentColor => typeof value === 'object' && value !== null && 'hex' in value;

/** Las listas (épocas, detalles) son iguales si tienen lo mismo, en cualquier orden. De un color no cuenta la zona: la persona no la ve. */
function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item) => b.some((other) => sameValue(item, other)));
  if (isColor(a) && isColor(b)) return a.hex === b.hex;
  return a === b;
}

export const sameFields = (a: GarmentDraft, b: GarmentDraft, fields: readonly DraftField[] = DRAFT_FIELDS): boolean =>
  fields.every((field) => (field === 'name' ? a.name.trim() === b.name.trim() : sameValue(a[field], b[field])));

/** Los datos obligatorios que faltan, con el nombre que tienen en la pantalla. */
export function missingFields(draft: GarmentDraft): string[] {
  return [
    draft.name.trim() === '' ? 'nombre' : null,
    draft.color === null ? 'colores' : null,
    draft.category === null ? 'tipo' : null,
    draft.seasons.length === 0 ? 'clima' : null,
  ].filter((item) => item !== null);
}

/** Lo que se guarda; null si falta un dato obligatorio. */
export function valuesOf(draft: GarmentDraft, newPhotoUri: string | null): GarmentFormValues | null {
  const { category, color } = draft;
  if (category === null || color === null || missingFields(draft).length > 0) return null;
  return {
    name: draft.name,
    category,
    seasons: [...draft.seasons],
    corte: draft.corte,
    calzadoTipo: draft.calzadoTipo,
    estampado: draft.estampado,
    formalidad: shownFormalidad(draft),
    subtipo: draft.subtipo,
    material: draft.material,
    sporty: draft.sporty,
    classic: draft.classic,
    color,
    secondaryColors: [...draft.secondaryColors],
    newPhotoUri,
    espejada: false,
  };
}

/** Los datos como los piden los casos de uso de agregar y de editar; la foto va aparte. */
export const fieldsToSave = ({ color, newPhotoUri, ...values }: GarmentFormValues) => ({ ...values, colorHex: color.hex, colorName: color.name });

/** La edición de `garment`, que es la prenda como quedó la última vez que se guardó. */
export const editOf = (garment: Garment, values: GarmentFormValues): GarmentEdit => ({
  ...fieldsToSave(values),
  id: garment.id,
  nombreAlAbrir: garment.name,
  detalleAlAbrir: { subtipo: garment.subtipo, material: garment.material },
  newPhotoUri: values.newPhotoUri,
});
