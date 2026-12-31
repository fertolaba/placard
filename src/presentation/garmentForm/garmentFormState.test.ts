import type { DetectionResult, GarmentTypeDetection } from '../../domain/services/CategoryDetector';
import { GARMENT_COLORS, type GarmentColor } from '../../domain/services/garmentColors';
import {
  changeCategory,
  chooseFormalidad,
  chooseMainColor,
  DRAFT_FIELDS,
  draftFrom,
  EMPTY_DRAFT,
  missingFields,
  sameFields,
  shownFields,
  toggleSecondaryColor,
  valuesOf,
  type GarmentDraft,
  type GarmentFormInitial,
} from './garmentDraft';
import {
  createFormState,
  detectedFields,
  garmentFormReducer,
  hintOf,
  SHEET_FIELDS,
  sheetSuggestion,
  type GarmentFormAction,
  type GarmentFormState,
} from './garmentFormState';

const color = (name: string): GarmentColor => GARMENT_COLORS.find((item) => item.name === name)!;
const run = (state: GarmentFormState, ...actions: GarmentFormAction[]) => actions.reduce(garmentFormReducer, state);

const SHOE: GarmentTypeDetection = {
  type: 'Zapatilla',
  category: 'calzado',
  sleeve: null,
  seasons: ['verano', 'entretiempo', 'invierno'],
  cut: null,
  calzadoTipo: 'baja',
  sporty: false,
  classic: false,
  estampado: 'grafico',
  formalidad: 'casual',
  subtipo: 'zapatilla',
  material: 'gamuza',
  dominantColor: color('Verde oliva'),
  secondaryColors: [color('Blanco')],
};
const JACKET: GarmentTypeDetection = { ...SHOE, type: 'Campera', category: 'arriba', calzadoTipo: null, subtipo: 'campera_de_cuero', material: 'cuero' };
const SAVED: GarmentFormInitial = {
  name: 'Remera vieja',
  category: 'arriba',
  colorHex: color('Negro').hex,
  colorName: 'Negro',
  secondaryColors: [],
  seasons: ['verano'],
  sporty: false,
  classic: false,
  imageUri: 'https://ejemplo.test/remera.jpg',
};

const finish = (result: DetectionResult): GarmentFormAction => ({ type: 'finishAnalysis', result, sex: null, aiAvailable: true });
const start: GarmentFormAction = { type: 'startAnalysis', newPhoto: true };
const analyzed = (detection: GarmentTypeDetection | null) => run(createFormState(undefined), start, finish({ status: 'ok', detection }));

describe('hojas', () => {
  it('entre todas editan todos los datos menos el nombre, sin repetir', () => {
    expect([...Object.values(SHEET_FIELDS).flat(), 'name'].sort()).toEqual([...DRAFT_FIELDS].sort());
  });

  it('cerrar sin "Listo" no cambia nada', () => {
    const before = createFormState(SAVED);
    const edited = run(before, { type: 'openSheet', id: 'clima' }, { type: 'editSheet', draft: { ...before.draft, seasons: ['invierno'] } });
    expect(edited.draft).toEqual(before.draft);
    const closed = run(edited, { type: 'closeSheet' });
    expect(closed.draft).toEqual(before.draft);
    expect(closed.sheet).toBeNull();
    expect(sameFields(closed.draft, closed.baseline)).toBe(true);
  });

  it('"Listo" aplica los cambios y volver a abrir parte de ellos', () => {
    const before = createFormState(SAVED);
    const done = run(
      before,
      { type: 'openSheet', id: 'clima' },
      { type: 'editSheet', draft: { ...before.draft, seasons: ['invierno'] } },
      { type: 'commitSheet' },
      { type: 'closeSheet' },
      { type: 'openSheet', id: 'clima' },
    );
    expect(done.draft.seasons).toEqual(['invierno']);
    expect(done.sheet?.draft.seasons).toEqual(['invierno']);
  });

  it('no se abren mientras se analiza', () => {
    expect(run(createFormState(undefined), start, { type: 'openSheet', id: 'tipo' }).sheet).toBeNull();
  });
});

describe('formalidad y clásica', () => {
  it('Clásico marca la prenda como clásica; Casual y Deportivo la desmarcan', () => {
    const classic = chooseFormalidad(EMPTY_DRAFT, 'clasico');
    expect(classic).toMatchObject({ formalidad: 'clasico', classic: true });
    expect(chooseFormalidad(classic, 'casual')).toMatchObject({ formalidad: 'casual', classic: false });
    expect(chooseFormalidad(classic, 'deportivo')).toMatchObject({ formalidad: 'deportivo', classic: false });
  });

  it('una prenda vieja clásica y sin formalidad no cuenta como cambiada, y al guardar queda como Clásico', () => {
    const state = createFormState({ ...SAVED, classic: true });
    expect(sameFields(state.draft, state.baseline)).toBe(true);
    expect(state.draft.formalidad).toBeUndefined();
    expect(valuesOf(state.draft, null)).toMatchObject({ classic: true, formalidad: 'clasico' });
  });

  it('volver a analizar no le cambia la formalidad a una prenda vieja clásica', () => {
    const state = run(createFormState({ ...SAVED, classic: true }), { type: 'startAnalysis', newPhoto: false }, finish({ status: 'ok', detection: SHOE }));
    expect(state.draft).toMatchObject({ classic: true, formalidad: undefined });
  });
});

describe('cambiar de categoría', () => {
  const shirt: GarmentDraft = { ...draftFrom(SAVED), corte: 'regular', sporty: true, estampado: 'logo' };

  it('limpia lo que ya no aplica y deja el resto', () => {
    expect(changeCategory(shirt, 'calzado')).toEqual({ ...shirt, category: 'calzado', corte: undefined, sporty: false });
    const shoe: GarmentDraft = { ...EMPTY_DRAFT, category: 'calzado', calzadoTipo: 'botita' };
    expect(changeCategory(shoe, 'abajo').calzadoTipo).toBeUndefined();
  });

  it('limpia el subtipo, que es de una sola categoría, y deja la tela', () => {
    const jacket: GarmentDraft = { ...shirt, subtipo: 'campera_de_jean', material: 'jean' };
    expect(changeCategory(jacket, 'abajo')).toMatchObject({ subtipo: undefined, material: 'jean' });
  });

  it('elegir la misma no toca nada', () => {
    expect(changeCategory(shirt, 'arriba')).toBe(shirt);
  });
});

describe('colores', () => {
  it('el principal no se repite en los detalles y no hay más de tres', () => {
    const names = ['Rojo', 'Blanco', 'Gris'];
    const full = names.reduce<GarmentDraft>((draft, name) => toggleSecondaryColor(draft, color(name)), { ...EMPTY_DRAFT, color: color('Negro') });
    expect(toggleSecondaryColor(full, color('Beige')).secondaryColors.map((item) => item.name)).toEqual(names);
    expect(toggleSecondaryColor(full, color('Rojo')).secondaryColors.map((item) => item.name)).toEqual(['Blanco', 'Gris']);
    expect(chooseMainColor(full, color('Blanco')).secondaryColors.map((item) => item.name)).toEqual(['Rojo', 'Gris']);
  });
});

describe('análisis de la foto', () => {
  it('completa una prenda nueva entera', () => {
    const state = analyzed(SHOE);
    expect(state.phase).toBe('completed');
    expect(state.draft).toMatchObject({ name: 'Zapatilla', category: 'calzado', calzadoTipo: 'baja', formalidad: 'casual', classic: false });
    expect(missingFields(state.draft)).toEqual([]);
  });

  it('si la IA falla, se puede completar a mano y guardar', () => {
    const failed = run(createFormState(undefined), start, finish({ status: 'failed' }));
    expect(failed.phase).toBe('failed');
    expect(failed.problem?.actionLabel).toBe('Reintentar análisis');
    expect(valuesOf(failed.draft, 'foto.jpg')).toBeNull();
    expect(missingFields(failed.draft)).toEqual(['nombre', 'colores', 'tipo', 'clima']);

    const byHand = (id: keyof typeof SHEET_FIELDS, change: Partial<GarmentDraft>) => (state: GarmentFormState) =>
      run(state, { type: 'openSheet', id }, { type: 'editSheet', draft: { ...state.draft, ...change } }, { type: 'commitSheet' }, { type: 'closeSheet' });
    const steps = [byHand('tipo', { category: 'abajo' }), byHand('colores', { color: color('Negro') }), byHand('clima', { seasons: ['invierno'] })];
    const done = steps.reduce((state, step) => step(state), run(failed, { type: 'rename', name: 'Jean' }));
    expect(valuesOf(done.draft, 'foto.jpg')).toMatchObject({ name: 'Jean', category: 'abajo', seasons: ['invierno'], newPhotoUri: 'foto.jpg' });
  });

  it('"Completar a mano" corta la espera y aprovecha el color ya leído', () => {
    const state = run(createFormState(undefined), start, { type: 'pixelColor', color: color('Rojo') }, { type: 'skipAnalysis', sex: null });
    expect(state.phase).toBe('idle');
    expect(state.draft.color).toEqual(color('Rojo'));
  });

  it('otra foto reemplaza lo que completó la IA, no lo que se cargó a mano', () => {
    const state = run(analyzed(SHOE), { type: 'rename', name: 'Mis Samba' }, start, finish({ status: 'ok', detection: { ...SHOE, calzadoTipo: 'alta' } }));
    expect(state.draft).toMatchObject({ name: 'Mis Samba', calzadoTipo: 'alta' });
  });

  it('en una prenda guardada solo completa lo vacío', () => {
    const detection: GarmentTypeDetection = { ...SHOE, type: 'Buzo', category: 'arriba', calzadoTipo: null, sporty: true };
    const state = run(createFormState(SAVED), { type: 'startAnalysis', newPhoto: false }, finish({ status: 'ok', detection }));
    expect(state.draft).toMatchObject({ name: 'Remera vieja', color: { name: 'Negro' }, seasons: ['verano'], sporty: false });
    expect(state.draft).toMatchObject({ formalidad: 'casual', estampado: 'grafico' });
    expect(hintOf(state, { editing: true, aiAvailable: true, hasPhoto: true, conDetalle: true })).toMatch(/^La IA completó: .*formalidad/);
  });

  it('marca como detectado solo lo que puso la IA y nadie cambió', () => {
    const opened = run(analyzed(SHOE), { type: 'openSheet', id: 'estilo' });
    expect(detectedFields(opened, null)).toEqual(expect.arrayContaining(['formalidad', 'estampado']));

    const changed = run(opened, { type: 'editSheet', draft: chooseFormalidad(opened.draft, 'deportivo') });
    expect(detectedFields(changed, null)).toContain('estampado');
    expect(detectedFields(changed, null)).not.toContain('formalidad');

    const reopened = run(changed, { type: 'commitSheet' }, { type: 'closeSheet' }, { type: 'openSheet', id: 'estilo' });
    expect(detectedFields(reopened, null)).not.toContain('formalidad');
  });

  it('un dato que ya estaba guardado no cuenta como detectado, aunque la IA diga lo mismo', () => {
    const saved = createFormState({ ...SAVED, formalidad: 'casual' });
    const state = run(saved, { type: 'startAnalysis', newPhoto: false }, finish({ status: 'ok', detection: SHOE }), { type: 'openSheet', id: 'estilo' });
    expect(detectedFields(state, null)).toContain('estampado');
    expect(detectedFields(state, null)).not.toContain('formalidad');
  });

  it('en una hoja cambiada a mano ofrece volver a lo que se vio en la foto', () => {
    const opened = run(analyzed(SHOE), { type: 'openSheet', id: 'tipo' });
    expect(sheetSuggestion(opened, null, true)).toMatchObject({ applied: true });
    const changed = run(opened, { type: 'editSheet', draft: changeCategory(opened.draft, 'abajo') });
    expect(sheetSuggestion(changed, null, true)).toMatchObject({
      applied: false,
      value: 'Calzado · Baja · Zapatilla · Gamuza',
      draft: { category: 'calzado', calzadoTipo: 'baja', subtipo: 'zapatilla', material: 'gamuza' },
    });
  });
});

describe('qué prenda es exactamente y la tela', () => {
  const again: GarmentFormAction = { type: 'startAnalysis', newPhoto: false };
  const editType = (state: GarmentFormState, change: Partial<GarmentDraft>) =>
    run(state, { type: 'openSheet', id: 'tipo' }, { type: 'editSheet', draft: { ...state.draft, ...change } }, { type: 'commitSheet' }, { type: 'closeSheet' });

  it('la IA los completa en una prenda nueva, y se guardan', () => {
    const { draft } = analyzed(JACKET);
    expect(valuesOf(draft, 'foto.jpg')).toMatchObject({ subtipo: 'campera_de_cuero', material: 'cuero' });
  });

  it('si no los distingue, quedan sin elegir y se puede guardar igual', () => {
    const { draft } = analyzed({ ...JACKET, subtipo: null, material: null });
    expect(draft).toMatchObject({ subtipo: undefined, material: undefined });
    expect(missingFields(draft)).toEqual([]);
  });

  it('al editar, lo guardado va y vuelve igual', () => {
    const { draft } = createFormState({ ...SAVED, subtipo: 'remera', material: 'algodon' });
    expect(valuesOf(draft, null)).toMatchObject({ subtipo: 'remera', material: 'algodon' });
  });

  it('volver a analizar no pisa lo guardado: solo completa el que falta', () => {
    const saved = createFormState({ ...SAVED, subtipo: 'campera_bomber' });
    const state = run(saved, again, finish({ status: 'ok', detection: JACKET }));
    expect(state.draft).toMatchObject({ subtipo: 'campera_bomber', material: 'cuero' });
  });

  it('otra foto no pisa la tela elegida a mano', () => {
    const state = run(editType(analyzed(JACKET), { material: 'gamuza' }), start, finish({ status: 'ok', detection: { ...JACKET, subtipo: 'campera_bomber' } }));
    expect(state.draft).toMatchObject({ subtipo: 'campera_bomber', material: 'gamuza' });
  });

  it('el subtipo no se completa si la IA vio otra categoría; la tela sí', () => {
    const state = run(createFormState({ ...SAVED, category: 'abajo' }), again, finish({ status: 'ok', detection: JACKET }));
    expect(state.draft).toMatchObject({ category: 'abajo', subtipo: undefined, material: 'cuero' });
    // Un perfil masculino no tiene "top": la prenda va a "arriba", donde ese subtipo no existe.
    const top: GarmentTypeDetection = { ...JACKET, category: 'top', subtipo: 'corset', material: 'satinado' };
    const mapped = run(createFormState(undefined), start, { type: 'finishAnalysis', result: { status: 'ok', detection: top }, sex: 'masculino', aiAvailable: true });
    expect(mapped.draft).toMatchObject({ category: 'arriba', subtipo: undefined, material: 'satinado' });
  });

  it('si se cambia uno a mano, la hoja ofrece volver a lo de la foto', () => {
    const changed = run(analyzed(JACKET), { type: 'openSheet', id: 'tipo' }, { type: 'editSheet', draft: { ...analyzed(JACKET).draft, material: undefined } });
    expect(sheetSuggestion(changed, null, true)).toMatchObject({ applied: false, value: 'Arriba · Campera de cuero · Cuero o símil', draft: { material: 'cuero' } });
  });

  it('sin las columnas en la base no se nombran ni se ofrecen, y no cuentan como un cambio', () => {
    const complete = createFormState({ ...SAVED, corte: 'regular', formalidad: 'casual', estampado: 'liso', secondaryColors: [color('Blanco')] });
    const state = run(complete, again, finish({ status: 'ok', detection: JACKET }));
    const options = { editing: true, aiAvailable: true, hasPhoto: true };
    expect(hintOf(state, { ...options, conDetalle: true })).toBe('La IA completó: tipo de prenda y tela');
    expect(hintOf(state, { ...options, conDetalle: false })).toBe('La IA no sumó datos nuevos');
    expect(sameFields(state.draft, state.baseline, shownFields(true))).toBe(false);
    expect(sameFields(state.draft, state.baseline, shownFields(false))).toBe(true);

    const byHand = run(state, { type: 'openSheet', id: 'tipo' }, { type: 'editSheet', draft: { ...state.draft, material: 'lona' } });
    expect(sheetSuggestion(byHand, null, false)).toMatchObject({ applied: true, value: 'Arriba · Regular', draft: { material: 'lona' } });
  });
});
