import type { ColorSecundario } from '../../domain/entities/Garment';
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
  asksCropped,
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
  grosor: null,
  seasons: ['verano', 'entretiempo', 'invierno'],
  cut: null,
  croppedEnDuda: false,
  modelo: null,
  punta: null,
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

describe('el clima sigue a la tela', () => {
  const REMERA: GarmentTypeDetection = { ...JACKET, type: 'Remera', subtipo: 'remera', material: 'algodon', sleeve: 'corta', grosor: 'fina', seasons: ['verano'] };
  const enHoja = (state: GarmentFormState, id: 'tipo' | 'clima', cambios: Partial<GarmentDraft>) =>
    run(state, { type: 'openSheet', id }, { type: 'editSheet', draft: { ...state.draft, ...cambios } }, { type: 'commitSheet' }, { type: 'closeSheet' });

  it('al cambiar la tela se actualiza, y sigue sin contar como elegido a mano', () => {
    const conFrisa = enHoja(analyzed(REMERA), 'tipo', { material: 'frisa' });
    expect(conFrisa.draft).toMatchObject({ material: 'frisa', seasons: ['entretiempo'] });
    expect(conFrisa.touched.has('seasons')).toBe(false);
    expect(enHoja(conFrisa, 'tipo', { material: 'algodon' }).draft.seasons).toEqual(['verano']);
  });

  it('cambiar otra cosa de esa hoja no lo toca', () => {
    expect(enHoja(analyzed(REMERA), 'tipo', { corte: 'oversize' }).draft.seasons).toEqual(['verano']);
  });

  it('dejar la tela vacía no vuelve al clima de la que se había corregido', () => {
    const conFrisa = enHoja(analyzed(REMERA), 'tipo', { material: 'frisa' });
    expect(enHoja(conFrisa, 'tipo', { material: undefined }).draft).toMatchObject({ material: undefined, seasons: ['entretiempo'] });
  });

  it('con el tipo y la tela en la misma hoja, vale si sigue siendo de arriba', () => {
    expect(enHoja(analyzed(REMERA), 'tipo', { category: 'top', material: 'frisa' }).draft.seasons).toEqual(['entretiempo']);
    expect(enHoja(analyzed(REMERA), 'tipo', { category: 'abajo', material: 'frisa' }).draft.seasons).toEqual(['verano']);
  });

  it('el que eligió la persona no se pisa', () => {
    const elegido = enHoja(analyzed(REMERA), 'clima', { seasons: ['invierno'] });
    expect(enHoja(elegido, 'tipo', { material: 'frisa' }).draft.seasons).toEqual(['invierno']);
  });

  it('el de una prenda guardada tampoco, aunque se la vuelva a analizar', () => {
    const guardada = createFormState({ ...SAVED, material: 'algodon' });
    expect(enHoja(guardada, 'tipo', { material: 'lana' }).draft.seasons).toEqual(['verano']);
    const analizada = run(guardada, { type: 'startAnalysis', newPhoto: false }, finish({ status: 'ok', detection: { ...REMERA, sleeve: 'larga' } }));
    expect(enHoja(analizada, 'tipo', { material: 'lana' }).draft.seasons).toEqual(['verano']);
  });

  it('la tela cargada antes de la foto también cuenta', () => {
    const conTela = enHoja(createFormState(undefined), 'tipo', { category: 'arriba', material: 'frisa' });
    expect(run(conTela, start, finish({ status: 'ok', detection: REMERA })).draft).toMatchObject({ material: 'frisa', seasons: ['entretiempo'] });
  });

  it('lo que la hoja Clima ofrece de la foto sale de la tela corregida', () => {
    const conFrisa = enHoja(analyzed(REMERA), 'tipo', { material: 'frisa' });
    const hoja = run(conFrisa, { type: 'openSheet', id: 'clima' });
    expect(sheetSuggestion(hoja, null, true)).toMatchObject({ draft: { seasons: ['entretiempo'] }, applied: true });
  });

  it('en lo que no es de arriba, o sin ver la manga, la tela no lo cambia', () => {
    expect(enHoja(analyzed(SHOE), 'tipo', { material: 'lona' }).draft.seasons).toEqual(SHOE.seasons);
    expect(enHoja(analyzed({ ...REMERA, sleeve: null }), 'tipo', { material: 'frisa' }).draft.seasons).toEqual(['verano']);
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

  it('si cada uno es zona grande o detalle viaja de la IA a lo que se guarda', () => {
    const secondaryColors: ColorSecundario[] = [{ ...color('Blanco'), zona: 'detalle' }, { ...color('Rojo'), zona: 'grande' }];
    expect(valuesOf(analyzed({ ...SHOE, secondaryColors }).draft, 'foto.jpg')?.secondaryColors).toEqual(secondaryColors);
    expect(valuesOf(createFormState({ ...SAVED, secondaryColors }).draft, null)?.secondaryColors).toEqual(secondaryColors);
  });

  it('uno agregado a mano queda sin zona, y la zona sola no es un cambio sin guardar', () => {
    const white: ColorSecundario = { ...color('Blanco'), zona: 'detalle' };
    const { draft } = createFormState({ ...SAVED, secondaryColors: [white] });
    const readded = toggleSecondaryColor(toggleSecondaryColor(draft, white), white);
    expect(readded.secondaryColors).toEqual([color('Blanco')]);
    expect(sameFields(readded, draft)).toBe(true);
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

describe('¿es cropped?', () => {
  const again: GarmentFormAction = { type: 'startAnalysis', newPhoto: false };
  const yes: GarmentFormAction = { type: 'answerCropped', cropped: true };
  const no: GarmentFormAction = { type: 'answerCropped', cropped: false };
  const DOUBT: GarmentTypeDetection = { ...JACKET, type: 'Remera', subtipo: 'remera', cut: 'regular', croppedEnDuda: true };
  const seen = (detection: GarmentTypeDetection) => finish({ status: 'ok', detection });
  const editType = (state: GarmentFormState, change: (draft: GarmentDraft) => GarmentDraft) =>
    run(state, { type: 'openSheet', id: 'tipo' }, { type: 'editSheet', draft: change(state.draft) }, { type: 'commitSheet' }, { type: 'closeSheet' });

  it('se pregunta solo si la foto dejó la duda, y no mientras analiza', () => {
    expect(asksCropped(createFormState(undefined), null)).toBe(false);
    expect(asksCropped(analyzed({ ...DOUBT, croppedEnDuda: false }), null)).toBe(false);
    expect(asksCropped(analyzed(DOUBT), null)).toBe(true);
    expect(asksCropped(run(analyzed(DOUBT), again), null)).toBe(false);
    expect(asksCropped(run(analyzed(DOUBT), start), null)).toBe(false);
    expect(asksCropped(run(analyzed(DOUBT), again, finish({ status: 'failed' })), null)).toBe(false);
  });

  it('solo si la categoría que quedó tiene ese corte', () => {
    const saved = createFormState({ ...SAVED, category: 'abajo' });
    expect(asksCropped(run(saved, again, seen(DOUBT)), null)).toBe(false);
    // Un top en un perfil masculino queda en "arriba", que también puede ser cropped.
    const top = run(createFormState(undefined), start, { type: 'finishAnalysis', result: { status: 'ok', detection: { ...DOUBT, category: 'top' } }, sex: 'masculino', aiAvailable: true });
    expect(top.draft.category).toBe('arriba');
    expect(asksCropped(top, 'masculino')).toBe(true);
  });

  it('"Sí" pone el corte, saca la pregunta y la hoja no ofrece volver al otro', () => {
    const state = run(analyzed(DOUBT), yes);
    expect(asksCropped(state, null)).toBe(false);
    expect(valuesOf(state.draft, 'foto.jpg')?.corte).toBe('cropped');
    expect(sheetSuggestion(run(state, { type: 'openSheet', id: 'tipo' }), null, false)).toMatchObject({ applied: true, value: 'Arriba · Cropped' });
  });

  it('"No" deja el corte como está, también si estaba vacío', () => {
    for (const cut of ['regular', null]) {
      const state = run(analyzed({ ...DOUBT, cut }), no);
      expect(asksCropped(state, null)).toBe(false);
      expect(state.draft.corte).toBe(cut ?? undefined);
    }
  });

  it('contestada, no vuelve con otro análisis ni con otra foto, y la respuesta queda', () => {
    for (const restart of [again, start]) {
      const cropped = run(analyzed(DOUBT), yes, restart, seen(DOUBT));
      expect(asksCropped(cropped, null)).toBe(false);
      expect(cropped.draft.corte).toBe('cropped');

      const notCropped = run(analyzed({ ...DOUBT, cut: null }), no, restart, seen(DOUBT));
      expect(asksCropped(notCropped, null)).toBe(false);
      expect(run(analyzed({ ...DOUBT, cut: null }), no, restart, seen({ ...DOUBT, cut: 'cropped', croppedEnDuda: false })).draft.corte).toBeUndefined();
    }
  });

  it('"No" no deja fijo el corte que puso la IA: con la foto de otra prenda se corrige', () => {
    const state = run(analyzed(DOUBT), no, start, seen({ ...DOUBT, cut: 'oversize', croppedEnDuda: false }));
    expect(state.draft.corte).toBe('oversize');
  });

  it('un corte vacío por cambiar la categoría no frena la pregunta ni el corte de otra foto', () => {
    const pants = analyzed({ ...DOUBT, category: 'abajo', subtipo: null, cut: 'baggy', croppedEnDuda: false });
    const moved = editType(pants, (draft) => changeCategory(draft, 'arriba'));
    expect(moved.draft.corte).toBeUndefined();
    expect(asksCropped(run(moved, start, seen({ ...DOUBT, cut: null })), null)).toBe(true);
    expect(run(moved, start, seen({ ...DOUBT, cut: 'cropped', croppedEnDuda: false })).draft.corte).toBe('cropped');
  });

  it('sin contestar, otra foto vuelve a preguntar solo si también deja la duda', () => {
    expect(asksCropped(run(analyzed(DOUBT), start, seen(DOUBT)), null)).toBe(true);
    const clear = run(analyzed(DOUBT), start, seen({ ...DOUBT, cut: 'cropped', croppedEnDuda: false }));
    expect(asksCropped(clear, null)).toBe(false);
    expect(clear.draft.corte).toBe('cropped');
  });

  it('al editar, no se pregunta si ya tiene corte; si está vacío, sí', () => {
    const withCut = run(createFormState({ ...SAVED, corte: 'oversize' }), again, seen(DOUBT));
    expect(asksCropped(withCut, null)).toBe(false);
    expect(withCut.draft.corte).toBe('oversize');

    const empty = run(createFormState(SAVED), again, seen(DOUBT));
    expect(asksCropped(empty, null)).toBe(true);
    expect(asksCropped(run(empty, no, again, seen(DOUBT)), null)).toBe(false);
  });

  it('se va al cambiar el corte o la categoría desde la hoja, no con otro cambio', () => {
    expect(asksCropped(editType(analyzed(DOUBT), (draft) => ({ ...draft, corte: 'boxy' })), null)).toBe(false);
    const top = editType(analyzed(DOUBT), (draft) => changeCategory(draft, 'top'));
    expect(top.draft).toMatchObject({ category: 'top', corte: 'regular' });
    expect(asksCropped(top, null)).toBe(false);
    expect(asksCropped(editType(analyzed(DOUBT), (draft) => ({ ...draft, material: 'algodon' })), null)).toBe(true);
  });

  it('sin contestar se puede guardar, con el corte que haya', () => {
    const withCut = analyzed(DOUBT);
    expect(missingFields(withCut.draft)).toEqual([]);
    expect(valuesOf(withCut.draft, 'foto.jpg')?.corte).toBe('regular');
    expect(valuesOf(analyzed({ ...DOUBT, cut: null }).draft, 'foto.jpg')).toMatchObject({ category: 'arriba', corte: undefined });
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

describe('el nombre guardado cambia con la ficha abierta', () => {
  const renombrada: GarmentFormAction = { type: 'renombrada', name: 'Nike SB Dunk Low Rodeo' };
  const sinCambios = ({ draft, baseline }: GarmentFormState) => sameFields(draft, baseline);

  it('se ve el nuevo sin que quede un cambio por guardar, y las demás ediciones siguen', () => {
    const abierta = createFormState(SAVED);
    const state = run(abierta, renombrada);
    expect([state.draft.name, sinCambios(state)]).toEqual(['Nike SB Dunk Low Rodeo', true]);

    const enLaHoja: GarmentDraft = { ...abierta.draft, seasons: ['invierno'] };
    const editada = run(abierta, { type: 'openSheet', id: 'clima' }, { type: 'editSheet', draft: enLaHoja }, { type: 'commitSheet' });
    const despues = run(editada, renombrada);
    expect(despues.draft).toEqual({ ...editada.draft, name: 'Nike SB Dunk Low Rodeo' });
    expect(sameFields(despues.draft, despues.baseline, ['name'])).toBe(true);
  });

  it('lo que la persona está escribiendo no se pisa', () => {
    const state = run(createFormState(SAVED), { type: 'rename', name: 'Las del rec' }, renombrada);
    expect([state.draft.name, state.baseline.name]).toEqual(['Las del rec', 'Nike SB Dunk Low Rodeo']);
  });

  it('con una hoja abierta, "Listo" no trae de vuelta el nombre de antes', () => {
    const state = run(createFormState(SAVED), { type: 'openSheet', id: 'clima' }, renombrada, { type: 'commitSheet' });
    expect([state.draft.name, sinCambios(state)]).toEqual(['Nike SB Dunk Low Rodeo', true]);
  });
});
