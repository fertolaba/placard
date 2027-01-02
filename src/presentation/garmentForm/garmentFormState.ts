import type { Sex } from '../../domain/entities/Sex';
import type { DetectionResult, GarmentTypeDetection } from '../../domain/services/CategoryDetector';
import { cutsFor } from '../../domain/services/garmentCatalog';
import type { GarmentColor } from '../../domain/services/garmentColors';
import { analysisProblemOf, type AnalysisProblem } from '../components/garmentAnalysisStatus';
import { climaPropuesto, fillFromDetection, isEmptyField } from './fillFromDetection';
import {
  DRAFT_FIELDS,
  draftFrom,
  EMPTY_DRAFT,
  missingFields,
  sameFields,
  shownFields,
  shownFormalidad,
  type DraftField,
  type GarmentDraft,
  type GarmentFormInitial,
} from './garmentDraft';
import { estampadoTextsOf, joinList, sheetValue, type SheetId } from './garmentSummary';
import {
  acomodarSola,
  COMO_ESTABA,
  deshacerVuelta,
  empezarDeNuevo,
  espejarAMano,
  girarAMano,
  type OrientacionDeLaFoto,
} from './orientacionDeLaFoto';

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
  baseline: GarmentDraft; // cómo estaba al abrir o la última vez que se guardó, para saber si hay cambios
  draft: GarmentDraft;
  touched: ReadonlySet<DraftField>; // lo que cargó la persona: la IA no lo pisa
  notCropped: boolean; // contestó que no es cropped: no se le vuelve a preguntar ni se le pone
  sheet: { id: SheetId; draft: GarmentDraft } | null; // la hoja abierta trabaja sobre una copia: solo "Listo" la aplica
  phase: AnalysisPhase;
  problem: AnalysisProblem | null;
  filled: readonly DraftField[]; // lo que completó el último análisis
  detection: GarmentTypeDetection | null;
  pixelColor: GarmentColor | null; // el color leído de los píxeles de la foto nueva
  foto: OrientacionDeLaFoto;
}

export type GarmentFormAction =
  | { type: 'rename'; name: string }
  | { type: 'openSheet'; id: SheetId }
  | { type: 'editSheet'; draft: GarmentDraft }
  | { type: 'commitSheet' }
  | { type: 'closeSheet' }
  | { type: 'answerCropped'; cropped: boolean }
  | { type: 'startAnalysis'; newPhoto: boolean }
  | { type: 'pixelColor'; color: GarmentColor | null }
  | { type: 'skipAnalysis'; sex: Sex | null }
  // `fotoDecidida`: de antes de abrir la ficha ya se sabe que esta foto no se espeja sola
  | { type: 'finishAnalysis'; result: DetectionResult; sex: Sex | null; aiAvailable: boolean; fotoDecidida?: boolean }
  | { type: 'espejar' }
  | { type: 'girar' }
  | { type: 'deshacerVuelta' }
  | { type: 'renombrada'; name: string } // el nombre guardado cambió con la ficha abierta
  | { type: 'fotoCambiada' } // la de la prenda cambió desde otra pantalla: lo que se le hizo a la de antes no va
  | { type: 'saved'; initial: GarmentFormInitial }; // se guardó y la ficha sigue abierta

export function createFormState(initial: GarmentFormInitial | undefined): GarmentFormState {
  const draft = initial ? draftFrom(initial) : EMPTY_DRAFT;
  return {
    baseline: draft,
    draft,
    // Al editar, todo lo guardado cuenta como cargado a mano. Un corte vacío no lo eligió nadie: se puede preguntar si es cropped.
    touched: new Set(initial ? DRAFT_FIELDS.filter((field) => field !== 'corte' || !isEmptyField(draft, field)) : []),
    notCropped: false,
    sheet: null,
    phase: 'idle',
    problem: null,
    filled: [],
    detection: null,
    pixelColor: null,
    foto: COMO_ESTABA,
  };
}

/** La foto nueva empieza de cero: se borra lo que había completado la anterior, no lo que cargó la persona. */
function clearUntouched(draft: GarmentDraft, touched: ReadonlySet<DraftField>): GarmentDraft {
  const kept = Object.fromEntries(DRAFT_FIELDS.filter((field) => touched.has(field)).map((field) => [field, draft[field]]));
  return { ...EMPTY_DRAFT, ...kept };
}

/** Completa lo vacío y lo que nadie cargó a mano. Si la persona dijo que no es cropped, justo ese corte no. */
function fillDraft(state: GarmentFormState, detection: GarmentTypeDetection | null, sex: Sex | null) {
  const { draft, touched, notCropped, pixelColor } = state;
  const refused = (field: DraftField) => notCropped && field === 'corte' && detection?.cut === 'cropped';
  const canFill = (field: DraftField) => (!touched.has(field) || isEmptyField(draft, field)) && !refused(field);
  return fillFromDetection(draft, { detection, pixelColor }, sex, canFill);
}

function touchedBySheet(state: GarmentFormState, next: GarmentDraft): ReadonlySet<DraftField> {
  const changed = DRAFT_FIELDS.filter((field) => !sameFields(state.draft, next, [field]));
  if (changed.includes('formalidad')) changed.push('classic'); // van juntos: ver chooseFormalidad
  return new Set([...state.touched, ...changed]);
}

/** Con otra tela, el clima que se propuso cambia; si la dejó vacía, no. El que eligió la persona, o el de una prenda guardada, tampoco. */
function conClimaDeLaTela({ draft: antes, touched, detection }: GarmentFormState, draft: GarmentDraft): GarmentDraft {
  const loEligio = touched.has('seasons') || !sameFields(antes, draft, ['seasons']);
  if (loEligio || !detection || !draft.material || antes.material === draft.material) return draft;
  return { ...draft, seasons: climaPropuesto(draft, detection) ?? draft.seasons };
}

/** El nombre nuevo es el punto de partida, y se ve salvo que la persona ya haya escrito otro. También en la copia de la hoja abierta. */
function renombrar(state: GarmentFormState, name: string): GarmentFormState {
  const { baseline, draft, sheet } = state;
  const conNombre = (copia: GarmentDraft) => (sameFields(copia, baseline, ['name']) ? { ...copia, name } : copia);
  return { ...state, baseline: { ...baseline, name }, draft: conNombre(draft), sheet: sheet && { ...sheet, draft: conNombre(sheet.draft) } };
}

const withoutDoubt = (detection: GarmentTypeDetection | null) => detection && { ...detection, croppedEnDuda: false };

export function garmentFormReducer(state: GarmentFormState, action: GarmentFormAction): GarmentFormState {
  switch (action.type) {
    case 'rename':
      return { ...state, draft: { ...state.draft, name: action.name }, touched: new Set([...state.touched, 'name']) };
    case 'openSheet':
      return state.phase === 'running' ? state : { ...state, sheet: { id: action.id, draft: state.draft } };
    case 'editSheet':
      return state.sheet ? { ...state, sheet: { ...state.sheet, draft: action.draft } } : state;
    case 'commitSheet': {
      if (!state.sheet) return state;
      const { draft } = state.sheet;
      const sameType = sameFields(state.draft, draft, ['category', 'corte']);
      const detection = sameType ? state.detection : withoutDoubt(state.detection); // ya decidió: no hace falta preguntarle
      return { ...state, draft: conClimaDeLaTela(state, draft), touched: touchedBySheet(state, draft), detection };
    }
    case 'closeSheet':
      return { ...state, sheet: null };
    case 'answerCropped': {
      const detection = withoutDoubt(state.detection);
      // El corte que queda lo puso la IA: otra foto lo puede cambiar.
      if (!action.cropped) return { ...state, detection, notCropped: true };
      return {
        ...state,
        draft: { ...state.draft, corte: 'cropped' },
        touched: new Set([...state.touched, 'corte' as const]),
        detection: detection && { ...detection, cut: 'cropped' }, // si no, la hoja Tipo ofrecería volver al otro corte
      };
    }
    case 'startAnalysis': {
      const fresh = { ...state, phase: 'running' as const, problem: null, filled: [] };
      if (!action.newPhoto) return fresh;
      return {
        ...fresh,
        draft: clearUntouched(state.draft, state.touched),
        detection: null,
        pixelColor: null,
        foto: empezarDeNuevo(state.foto),
      };
    }
    case 'pixelColor':
      return { ...state, pixelColor: action.color };
    case 'skipAnalysis':
      return { ...state, phase: 'idle', draft: fillDraft(state, null, action.sex).draft };
    case 'finishAnalysis': {
      const { result, sex, aiAvailable, fotoDecidida = false } = action;
      const detection = result.status === 'ok' ? result.detection : null;
      const problem = analysisProblemOf(result);
      const phase = problem ? 'failed' : detection ? 'completed' : aiAvailable ? 'unrecognized' : 'idle';
      const { draft, filled } = fillDraft(state, detection, sex);
      // Si la persona cargó que es otra prenda, vale eso: no es un calzado para acomodar.
      const esCalzado = detection?.category === 'calzado' && draft.category === 'calzado';
      const foto = esCalzado ? acomodarSola(state.foto, detection.punta, fotoDecidida) : state.foto;
      return { ...state, draft, filled, phase, problem, detection, foto };
    }
    case 'espejar':
      return { ...state, foto: espejarAMano(state.foto) };
    case 'girar':
      return { ...state, foto: girarAMano(state.foto) };
    case 'deshacerVuelta':
      return { ...state, foto: deshacerVuelta(state.foto) };
    case 'renombrada':
      return renombrar(state, action.name);
    case 'fotoCambiada':
      return { ...state, foto: empezarDeNuevo(state.foto) };
    case 'saved':
      // Como recién abierta con lo guardado. Que no es cropped no se guarda en ningún lado: sin esto, se volvería a preguntar.
      return { ...createFormState(action.initial), notCropped: state.notCropped, foto: empezarDeNuevo(state.foto) };
  }
}

/** Por qué todavía no se puede guardar; null = se puede. */
export function saveBlockerOf(draft: GarmentDraft, removingBackground: boolean): string | null {
  const missing = missingFields(draft);
  if (missing.length > 0) return `Para guardar falta: ${joinList(missing)}.`;
  return removingBackground ? 'Esperá a que termine de quitarse el fondo o tocá "Usar la original".' : null;
}

/** Si hay que preguntar "¿Es cropped?": la foto dejó la duda, nadie eligió el corte ni contestó y la categoría tiene esa opción. */
export function asksCropped({ phase, detection, touched, notCropped, draft }: GarmentFormState, sex: Sex | null): boolean {
  const { category } = draft;
  if (phase !== 'completed' || !detection?.croppedEnDuda || notCropped) return false;
  if (touched.has('corte') && !isEmptyField(draft, 'corte')) return false; // uno vacío pudo quedar así al cambiar la categoría
  return category !== null && cutsFor(category, sex).includes('cropped');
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
