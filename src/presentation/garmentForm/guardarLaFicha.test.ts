import { InMemoryGarmentRepository } from '../../data/repositories/InMemoryGarmentRepository';
import type { Garment } from '../../domain/entities/Garment';
import type { GarmentTypeDetection } from '../../domain/services/CategoryDetector';
import { GARMENT_COLORS } from '../../domain/services/garmentColors';
import { UpdateGarment } from '../../domain/usecases/UpdateGarment';
import { changeCategory, DRAFT_FIELDS, editOf, initialOf, sameFields, valuesOf, type GarmentDraft } from './garmentDraft';
import { createFormState, garmentFormReducer, hintOf, saveBlockerOf, type GarmentFormAction, type GarmentFormState } from './garmentFormState';

const run = (state: GarmentFormState, ...actions: GarmentFormAction[]) => actions.reduce(garmentFormReducer, state);
const EDITANDO = { editing: true, aiAvailable: true, hasPhoto: true, conDetalle: true };

const DETECCION: GarmentTypeDetection = {
  type: 'Remera',
  category: 'arriba',
  sleeve: null,
  grosor: null,
  seasons: ['verano'],
  cut: null,
  croppedEnDuda: true,
  modelo: null,
  punta: null,
  calzadoTipo: null,
  sporty: false,
  classic: false,
  estampado: 'liso',
  formalidad: 'casual',
  subtipo: 'remera',
  material: 'algodon',
  dominantColor: GARMENT_COLORS[0],
  secondaryColors: [],
};

/** La ficha de una prenda guardada, con el mismo camino que la pantalla: editar, guardar y seguir desde lo que devolvió la base. */
async function abrirFicha() {
  const repository = new InMemoryGarmentRepository(async () => 'ana');
  const photos = { save: async (uri: string) => `guardada:${uri}`, remove: async () => undefined };
  const updateGarment = new UpdateGarment(repository, photos);
  let guardada: Garment = await repository.add({
    name: 'Remera verde',
    category: 'arriba',
    colorHex: '#2E7D32',
    colorName: 'Verde',
    secondaryColors: [],
    seasons: ['verano'],
    sporty: false,
    classic: false,
    photoRef: 'remera.jpg',
  });
  let state = createFormState(initialOf(guardada));
  return {
    repository,
    id: guardada.id,
    estado: () => state,
    hacer: (...actions: GarmentFormAction[]) => (state = run(state, ...actions)),
    editar: (cambios: Partial<GarmentDraft>) =>
      (state = run(
        state,
        { type: 'openSheet', id: 'tipo' },
        { type: 'editSheet', draft: { ...state.draft, ...cambios } },
        { type: 'commitSheet' },
        { type: 'closeSheet' },
      )),
    guardar: async (newPhotoUri: string | null = null) => {
      guardada = await updateGarment.execute(editOf(guardada, valuesOf(state.draft, newPhotoUri)!));
      state = run(state, { type: 'saved', initial: initialOf(guardada) });
      return guardada;
    },
  };
}

describe('guardar sin tocar un dato no lo borra', () => {
  // Required: si la prenda suma un dato, tsc pide agregarlo acá.
  const remera: Required<Omit<Garment, 'calzadoTipo'>> = {
    id: 'una',
    photoRef: 'foto.jpg',
    imageUri: 'https://fotos/foto.jpg',
    createdAt: new Date(0),
    secondaryColors: [{ hex: '#FFFFFF', name: 'Blanco' }],
    name: 'Remera verde',
    category: 'arriba',
    colorHex: '#2E7D32',
    colorName: 'Verde',
    seasons: ['verano', 'invierno'],
    sporty: true,
    classic: true,
    corte: 'oversize',
    estampado: 'grafico',
    formalidad: 'deportivo',
    subtipo: 'remera',
    material: 'algodon',
  };
  const { corte: _, ...sinCorte } = remera;
  const calzado = { category: 'calzado', calzadoTipo: 'gruesa', estampado: 'liso', subtipo: 'zapatilla', material: 'cuero' } as const;
  const zapatillas: Garment = { ...sinCorte, ...calzado, name: 'Zapatillas' };

  it.each([remera, zapatillas])('$name', (prenda) => {
    const { photoRef, imageUri, createdAt, ...datos } = prenda;
    const values = valuesOf(createFormState(initialOf(prenda)).draft, null)!;
    expect(editOf(prenda, values)).toEqual({
      ...datos,
      nombreAlAbrir: prenda.name,
      espejada: false,
      detalleAlAbrir: { subtipo: prenda.subtipo, material: prenda.material },
      newPhotoUri: null,
    });
  });
});

describe('después de guardar, con la ficha abierta', () => {
  it('lo guardado es el nuevo punto de partida: no quedan cambios y volver a editar cuenta desde ahí', async () => {
    const ficha = await abrirFicha();
    ficha.hacer({ type: 'rename', name: '  Remera de lino ' });
    expect(sameFields(ficha.estado().draft, ficha.estado().baseline)).toBe(false);

    await ficha.guardar();
    expect(ficha.estado().draft.name).toBe('Remera de lino');
    expect(sameFields(ficha.estado().draft, ficha.estado().baseline)).toBe(true);

    ficha.hacer({ type: 'rename', name: 'Remera verde' }); // el nombre de antes ahora es un cambio
    expect(sameFields(ficha.estado().draft, ficha.estado().baseline)).toBe(false);
  });

  it('lo que se cargó en la primera se puede cambiar, y también quitar, en la segunda', async () => {
    const ficha = await abrirFicha();
    ficha.editar({ material: 'algodon', subtipo: 'remera' });
    await expect(ficha.guardar()).resolves.toMatchObject({ material: 'algodon', subtipo: 'remera' });

    ficha.editar({ material: undefined, subtipo: 'musculosa' });
    const segunda = await ficha.guardar();
    expect([segunda.material, segunda.subtipo]).toEqual([undefined, 'musculosa']);
    await expect(ficha.repository.getById(ficha.id)).resolves.toEqual(segunda);
  });

  it('si el nombre cambió solo con la ficha abierta, guardar otro dato lo conserva y escribir otro lo reemplaza', async () => {
    const ficha = await abrirFicha();
    await ficha.repository.cambiarNombre(ficha.id, 'Remera de lino', 'Remera verde'); // la ficha todavía no se enteró
    ficha.editar({ material: 'algodon' });
    await expect(ficha.guardar()).resolves.toMatchObject({ name: 'Remera de lino', material: 'algodon' });
    ficha.hacer({ type: 'rename', name: 'La del verano' });
    await expect(ficha.guardar()).resolves.toMatchObject({ name: 'La del verano' });
  });

  it('cambiar de categoría y guardar deja la ficha igual que recién abierta con la prenda nueva', async () => {
    const ficha = await abrirFicha();
    ficha.editar({ ...changeCategory(ficha.estado().draft, 'calzado'), calzadoTipo: 'baja' });
    const guardada = await ficha.guardar();
    expect(ficha.estado()).toEqual(createFormState(initialOf(guardada)));
  });

  it('no queda nada del análisis anterior', async () => {
    const ficha = await abrirFicha();
    ficha.hacer(
      { type: 'startAnalysis', newPhoto: true },
      { type: 'pixelColor', color: GARMENT_COLORS[1] },
      { type: 'finishAnalysis', result: { status: 'ok', detection: DETECCION }, sex: null, aiAvailable: true },
    );
    expect(hintOf(ficha.estado(), EDITANDO)).toMatch(/^La IA completó/);

    const guardada = await ficha.guardar('nueva.jpg');
    expect(guardada.photoRef).toBe('guardada:nueva.jpg');
    expect(hintOf(ficha.estado(), EDITANDO)).toBe('Tocá un dato para cambiarlo');
    expect(ficha.estado()).toMatchObject({ phase: 'idle', problem: null, filled: [], detection: null, pixelColor: null, sheet: null });
  });

  it('lo que completó la IA y se guardó ya cuenta como cargado: otro análisis no lo pisa', async () => {
    const ficha = await abrirFicha();
    const analizar = (detection: GarmentTypeDetection) =>
      ficha.hacer(
        { type: 'startAnalysis', newPhoto: false },
        { type: 'finishAnalysis', result: { status: 'ok', detection }, sex: null, aiAvailable: true },
      );
    analizar(DETECCION);
    await ficha.guardar();
    analizar({ ...DETECCION, material: 'cuero', subtipo: 'camisa' });
    expect(ficha.estado().draft).toMatchObject({ material: 'algodon', subtipo: 'remera' });
    expect(sameFields(ficha.estado().draft, ficha.estado().baseline, DRAFT_FIELDS)).toBe(true);
  });

  it('si contestó que no es cropped, otro análisis no se lo vuelve a poner', async () => {
    const ficha = await abrirFicha();
    ficha.hacer({ type: 'answerCropped', cropped: false }, { type: 'rename', name: 'Otra' });
    await ficha.guardar();
    ficha.hacer(
      { type: 'startAnalysis', newPhoto: false },
      { type: 'finishAnalysis', result: { status: 'ok', detection: { ...DETECCION, cut: 'cropped' } }, sex: null, aiAvailable: true },
    );
    expect(ficha.estado().draft.corte).toBeUndefined();
  });
});

describe('qué impide guardar', () => {
  const completa = createFormState({
    name: 'Remera',
    category: 'arriba',
    colorHex: '#FFFFFF',
    colorName: 'Blanco',
    secondaryColors: [],
    seasons: ['verano'],
    sporty: false,
    classic: false,
  }).draft;

  it('nada, si está todo', () => expect(saveBlockerOf(completa, false)).toBeNull());

  it('nombra lo que falta, y eso va antes que el fondo', () => {
    expect(saveBlockerOf({ ...completa, name: ' ', seasons: [] }, true)).toBe('Para guardar falta: nombre y clima.');
  });

  it('avisa si todavía se está quitando el fondo', () => {
    expect(saveBlockerOf(completa, true)).toContain('Usar la original');
  });
});
