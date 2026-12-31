import type { Sex } from '../../domain/entities/Sex';
import type { DetectionResult, GarmentTypeDetection } from '../../domain/services/CategoryDetector';
import type { GarmentColor } from '../../domain/services/garmentColors';
import { analysisProblemOf, type AnalysisProblem } from '../components/garmentAnalysisStatus';
import { fillFromDetection, isEmptyField } from './fillFromDetection';
import {
  DRAFT_FIELDS,
  draftFrom,
  EMPTY_DRAFT,
  sameFields,
  shownFields,
  shownFormalidad,
  type DraftField,
  type GarmentDraft,
  type GarmentFormInitial,
} from './garmentDraft';
import { estampadoTextsOf, joinList, sheetValue, type SheetId } from './garmentSummary';

/** Qué datos edita cada hoja. Entre las cuatro, más el nombre, están todos los de la ficha. */
export const SHEET_FIELDS: Record<SheetId, readonly DraftField[]> = {
  colores: ['color', 'secondaryColors'],
  tipo: ['category', 'subtipo', 'material', 'corte', 'calzadoTipo', 'sporty'],
  clima: ['seasons'],
  estilo: ['formalidad', 'classic', 'estampado'],
};

export type AnalysisPhase =
  | 'idle' // sin análisis: todavía no hay foto, no hay IA configurada o se cortó la espera
  | 'running'
  | 'completed'
  | 'unrecognized' // la IA no vio una prenda que la app maneje
  | 'failed';

export interface GarmentFormState {
  baseline: GarmentDraft; // cómo estaba al abrir, para saber si hay cambios sin guardar
  draft: GarmentDraft;
  touched: ReadonlySet<DraftField>; // lo que cargó la persona: la IA no lo pisa
  sheet: { id: SheetId; draft: GarmentDraft } | null; // la hoja abierta trabaja sobre una copia: solo "Listo" la aplica
  phase: AnalysisPhase;
  problem: AnalysisProblem | null;
  filled: readonly DraftField[]; // lo que completó el último análisis
  detection: GarmentTypeDetection | null;
  pixelColor: GarmentColor | null; // el color leído de los píxeles de la foto nueva
}

export type GarmentFormAction =
  | { type: 'rename'; name: string }
  | { type: 'openSheet'; id: SheetId }
  | { type: 'editSheet'; draft: GarmentDraft }
  | { type: 'commitSheet' }
  | { type: 'closeSheet' }
  | { type: 'startAnalysis'; newPhoto: boolean }
  | { type: 'pixelColor'; color: GarmentColor | null }
  | { type: 'skipAnalysis'; sex: Sex | null }
  | { type: 'finishAnalysis'; result: DetectionResult; sex: Sex | null; aiAvailable: boolean };

export function createFormState(initial: GarmentFormInitial | undefined): GarmentFormState {
  const draft = initial ? draftFrom(initial) : EMPTY_DRAFT;
  return {
    baseline: draft,
    draft,
    touched: new Set(initial ? DRAFT_FIELDS : []), // al editar, todo lo guardado cuenta como cargado a mano
    sheet: null,
    phase: 'idle',
    problem: null,
    filled: [],
    detection: null,
    pixelColor: null,
  };
}

/** La foto nueva empieza de cero: se borra lo que había completado la anterior, no lo que cargó la persona. */
function clearUntouched(draft: GarmentDraft, touched: ReadonlySet<DraftField>): GarmentDraft {
  const kept = Object.fromEntries(DRAFT_FIELDS.filter((field) => touched.has(field)).map((field) => [field, draft[field]]));
  return { ...EMPTY_DRAFT, ...kept };
}

/** Completa lo vacío y lo que nadie cargó a mano. */
function fillDraft(state: GarmentFormState, detection: GarmentTypeDetection | null, sex: Sex | null) {
  const { draft, touched, pixelColor } = state;
  return fillFromDetection(draft, { detection, pixelColor }, sex, (field) => !touched.has(field) || isEmptyField(draft, field));
}

function touchedBySheet(state: GarmentFormState, next: GarmentDraft): ReadonlySet<DraftField> {
  const changed = DRAFT_FIELDS.filter((field) => !sameFields(state.draft, next, [field]));
  if (changed.includes('formalidad')) changed.push('classic'); // van juntos: ver chooseFormalidad
  return new Set([...state.touched, ...changed]);
}

export function garmentFormReducer(state: GarmentFormState, action: GarmentFormAction): GarmentFormState {
  switch (action.type) {
    case 'rename':
      return { ...state, draft: { ...state.draft, name: action.name }, touched: new Set([...state.touched, 'name']) };
    case 'openSheet':
      return state.phase === 'running' ? state : { ...state, sheet: { id: action.id, draft: state.draft } };
    case 'editSheet':
      return state.sheet ? { ...state, sheet: { ...state.sheet, draft: action.draft } } : state;
    case 'commitSheet':
      return state.sheet ? { ...state, draft: state.sheet.draft, touched: touchedBySheet(state, state.sheet.draft) } : state;
    case 'closeSheet':
      return { ...state, sheet: null };
    case 'startAnalysis': {
      const fresh = { ...state, phase: 'running' as const, problem: null, filled: [] };
      if (!action.newPhoto) return fresh;
      return { ...fresh, draft: clearUntouched(state.draft, state.touched), detection: null, pixelColor: null };
    }
    case 'pixelColor':
      return { ...state, pixelColor: action.color };
    case 'skipAnalysis':
      return { ...state, phase: 'idle', draft: fillDraft(state, null, action.sex).draft };
    case 'finishAnalysis': {
      const { result, sex, aiAvailable } = action;
      const detection = result.status === 'ok' ? result.detection : null;
      const problem = analysisProblemOf(result);
      const phase = problem ? 'failed' : detection ? 'completed' : aiAvailable ? 'unrecognized' : 'idle';
      return { ...state, ...fillDraft(state, detection, sex), phase, problem, detection };
    }
  }
}

/** Lo que la foto sugiere para la hoja abierta; null si no trajo nada para esos datos. */
export interface SheetSuggestion {
  draft: GarmentDraft; // la copia de la hoja con lo detectado puesto
  value: string;
  applied: boolean; // la hoja ya tiene lo mismo que se vio en la foto
}

export function sheetSuggestion(state: GarmentFormState, sex: Sex | null, conDetalle: boolean): SheetSuggestion | null {
  const { sheet, detection, pixelColor } = state;
  if (!sheet) return null;
  const fields = SHEET_FIELDS[sheet.id].filter((field) => shownFields(conDetalle).includes(field));
  const { draft, filled } = fillFromDetection(sheet.draft, { detection, pixelColor }, sex, (field) => fields.includes(field));
  const value = sheetValue(sheet.id, draft, conDetalle);
  if (filled.length === 0 || value === null) return null;
  // Se compara lo que dice `value`: "clásica" y "camiseta de fútbol" no están, y la formalidad va como se muestra.
  const visible = fields.filter((field) => field !== 'classic' && field !== 'sporty' && field !== 'formalidad');
  const applied = sameFields(draft, sheet.draft, visible) && (sheet.id !== 'estilo' || shownFormalidad(draft) === shownFormalidad(sheet.draft));
  return { draft, value, applied };
}

/** Los datos de la hoja abierta que completó la IA y siguen como los dejó: si la persona los cambia, dejan de estar. */
export function detectedFields({ sheet, filled, detection, pixelColor }: GarmentFormState, sex: Sex | null): DraftField[] {
  if (!sheet) return [];
  const { draft } = fillFromDetection(sheet.draft, { detection, pixelColor }, sex, (field) => filled.includes(field));
  return filled.filter((field) => sameFields(draft, sheet.draft, [field]));
}

const FIELD_LABELS: Partial<Record<DraftField, string>> = {
  subtipo: 'tipo de prenda',
  material: 'tela',
  corte: 'corte',
  calzadoTipo: 'tipo de calzado',
  formalidad: 'formalidad',
  secondaryColors: 'detalles de color',
};

/** La línea de debajo del nombre: qué hizo la IA y que cada dato se puede tocar. */
export function hintOf(
  state: GarmentFormState,
  options: { editing: boolean; aiAvailable: boolean; hasPhoto: boolean; conDetalle: boolean },
): string {
  const { phase, draft } = state;
  if (options.editing) {
    if (phase === 'unrecognized') return 'No reconocimos una prenda en la foto';
    if (phase !== 'completed') return 'Tocá un dato para cambiarlo';
    const filled = state.filled.filter((field) => shownFields(options.conDetalle).includes(field));
    const names = filled.flatMap((field) => (field === 'estampado' ? [estampadoTextsOf(draft).title.toLowerCase()] : (FIELD_LABELS[field] ?? [])));
    return names.length > 0 ? `La IA completó: ${joinList(names)}` : 'La IA no sumó datos nuevos';
  }
  if (phase === 'unrecognized') return 'No reconocimos una prenda en la foto. Completá los datos a mano.';
  if (phase === 'completed') return 'Completado con IA · tocá un dato para cambiarlo';
  if (!options.hasPhoto && options.aiAvailable) return 'Sumá una foto y la IA completa los datos';
  return 'Tocá un dato para completarlo';
}
