import { InMemoryGarmentRepository } from '../../data/repositories/InMemoryGarmentRepository';
import type { Garment } from '../../domain/entities/Garment';
import type { GarmentTypeDetection } from '../../domain/services/CategoryDetector';
import { GARMENT_COLORS } from '../../domain/services/garmentColors';
import type { Punta } from '../../domain/services/orientacion';
import { AddGarment } from '../../domain/usecases/AddGarment';
import { AddGarmentWithPhoto } from '../../domain/usecases/AddGarmentWithPhoto';
import { fieldsToSave, sameFields, valuesOf, type GarmentFormValues } from './garmentDraft';
import { createFormState, garmentFormReducer, type GarmentFormAction, type GarmentFormState } from './garmentFormState';
import { guardarConFoto } from './guardarConFoto';
import { espejarAMano } from './orientacionDeLaFoto';

const ZAPATILLA: GarmentTypeDetection = {
  type: 'Zapatilla',
  category: 'calzado',
  sleeve: null,
  grosor: null,
  seasons: ['verano'],
  cut: null,
  croppedEnDuda: false,
  modelo: null,
  punta: 'izquierda',
  calzadoTipo: 'baja',
  sporty: false,
  classic: false,
  estampado: 'logo',
  formalidad: 'casual',
  subtipo: 'zapatilla',
  material: 'cuero',
  dominantColor: GARMENT_COLORS[0],
  secondaryColors: [GARMENT_COLORS[1]],
};

const DE_LA_IA = { nombreAMano: false, modelo: null };
const run = (state: GarmentFormState, ...actions: GarmentFormAction[]) => actions.reduce(garmentFormReducer, state);
const analizada = (punta: Punta | null, detection: Partial<GarmentTypeDetection> = {}): GarmentFormAction => ({
  type: 'finishAnalysis',
  result: { status: 'ok', detection: { ...ZAPATILLA, ...detection, punta } },
  sex: null,
  aiAvailable: true,
});
const NUEVA: GarmentFormAction = { type: 'startAnalysis', newPhoto: true };
const cargada = (punta: Punta | null) => run(createFormState(undefined), NUEVA, analizada(punta));

/** Guarda una prenda nueva como la pantalla. `falla` = cuántas veces no se puede subir la foto. */
function placard({ falla = 0 } = {}) {
  let fallas = falla;
  const photos = {
    save: jest.fn(async (uri: string, _espejada?: boolean) => {
      if (fallas-- > 0) throw new Error('sin conexión');
      return `nube/${uri}`;
    }),
    remove: async () => undefined,
  };
  const repository = new InMemoryGarmentRepository(async () => 'ana');
  const agregar = new AddGarmentWithPhoto(new AddGarment(repository), photos, repository);
  const orientar = jest.fn(async (uri: string) => `acomodada-${uri}`);
  const anotarAcomodada = jest.fn(async () => undefined);
  const anotarQueNo = jest.fn(async () => undefined);
  const fotoOrientada = jest.fn(async () => undefined);
  const herramientas = {
    orientarFoto: { execute: orientar },
    orientacionDelCalzado: { anotarAcomodada, anotarQueNo },
    completarDatosDePrendas: { fotoOrientada },
  };
  const guardar = ({ draft, foto }: GarmentFormState, uri = 'foto.jpg') =>
    guardarConFoto(
      { values: valuesOf(draft, uri)!, archivo: uri, foto, refGuardada: null, archivoEspejado: false, origenDelNombre: DE_LA_IA },
      (values) => agregar.execute({ ...fieldsToSave(values), photoUri: values.newPhotoUri }),
      herramientas,
    );
  return { guardar, orientar, photos, anotarAcomodada, anotarQueNo, fotoOrientada, herramientas };
}

it('punta a la izquierda: se guarda espejada y se anota como acomodada', async () => {
  const { guardar, orientar, anotarAcomodada, anotarQueNo } = placard();
  const { prenda, fotoNueva } = await guardar(cargada('izquierda'));
  expect(orientar.mock.calls).toEqual([['foto.jpg', { espejada: true, giros: 0 }]]);
  expect([prenda.photoRef, fotoNueva]).toEqual(['nube/acomodada-foto.jpg', 'acomodada-foto.jpg']);
  expect(anotarAcomodada.mock.calls).toEqual([[prenda]]);
  expect(anotarQueNo).not.toHaveBeenCalled();
});

it('la foto guardada dice si quedó al revés de como se sacó: es lo que mira el buscador de modelos', async () => {
  const { guardar, photos } = placard();
  const ultima = () => photos.save.mock.calls.at(-1)?.[1];
  await guardar(cargada('izquierda'));
  expect(ultima()).toBe(true);
  await guardar(cargada('derecha'));
  expect(ultima()).toBe(false);
  await guardar(run(cargada('derecha'), { type: 'girar' }));
  expect(ultima()).toBe(false); // girada no es espejada
});

it.each([
  [false, false, false],
  [false, true, true],
  [true, false, true], // el recorte de una espejada sigue espejado
  [true, true, false], // espejar una espejada la deja como se sacó
])('archivo espejado: %s, se espeja ahora: %s → %s', async (archivoEspejado, espejar, espejada) => {
  const { herramientas } = placard();
  const { draft, foto } = cargada('derecha');
  const escribir = jest.fn(async (_values: GarmentFormValues) => ({ id: 'a', category: 'calzado', photoRef: 'x.jpg' }) as Garment);
  await guardarConFoto(
    {
      values: valuesOf(draft, 'recorte.png')!,
      archivo: 'recorte.png',
      foto: espejar ? espejarAMano(foto) : foto,
      refGuardada: null,
      archivoEspejado,
      origenDelNombre: DE_LA_IA,
    },
    escribir,
    herramientas,
  );
  expect(escribir.mock.calls[0][0].espejada).toBe(espejada);
});

it.each(['derecha', null] as const)('punta %s: se guarda la foto tal cual', async (punta) => {
  const { guardar, orientar } = placard();
  const { prenda } = await guardar(cargada(punta));
  expect(orientar).not.toHaveBeenCalled();
  expect(prenda.photoRef).toBe('nube/foto.jpg');
});

it('si deshizo, se guarda como la sacó y se anota que no, también si después cambió de foto', async () => {
  const { guardar, orientar, anotarAcomodada, anotarQueNo } = placard();
  const deshecha = run(cargada('izquierda'), { type: 'deshacerVuelta' }, NUEVA, analizada('izquierda'));
  const { prenda } = await guardar(deshecha, 'otra.jpg');
  expect(orientar).not.toHaveBeenCalled();
  expect(anotarQueNo.mock.calls).toEqual([[prenda.id]]);
  expect(anotarAcomodada).not.toHaveBeenCalled();
});

it('muchos toques se aplican de una sola vez, y volver a como estaba no aplica nada', async () => {
  const { guardar, orientar } = placard();
  const [espejar, girar]: GarmentFormAction[] = [{ type: 'espejar' }, { type: 'girar' }];
  await guardar(run(cargada('derecha'), espejar, girar, espejar, girar, girar));
  expect(orientar.mock.calls).toEqual([['foto.jpg', { espejada: false, giros: 1 }]]);
  await guardar(run(cargada('derecha'), espejar, espejar));
  expect(orientar).toHaveBeenCalledTimes(1);
});

it('si no se pudo guardar no se anota nada, y probar de nuevo parte de la foto sin tocar', async () => {
  const { guardar, orientar, anotarAcomodada } = placard({ falla: 1 });
  const ficha = cargada('izquierda');
  await expect(guardar(ficha)).rejects.toThrow('sin conexión');
  expect(anotarAcomodada).not.toHaveBeenCalled();
  await guardar(ficha);
  expect(orientar.mock.calls[1]).toEqual(orientar.mock.calls[0]);
});

it('espejar la que ya estaba guardada avisa que es la misma prenda en otro archivo; con una foto nueva o sin cambios, no', async () => {
  const { guardar, fotoOrientada, herramientas } = placard();
  const { prenda } = await guardar(cargada('izquierda'));
  expect(fotoOrientada).not.toHaveBeenCalled();

  const espejada: Garment = { ...prenda, photoRef: 'nube/otra.jpg' };
  const { draft, foto } = cargada('derecha');
  const editar = (estado: GarmentFormState['foto']) =>
    guardarConFoto(
      { values: valuesOf(draft, null)!, archivo: 'https://nube/foto.jpg', foto: estado, refGuardada: prenda.photoRef, archivoEspejado: false, origenDelNombre: DE_LA_IA },
      async ({ newPhotoUri }) => (newPhotoUri === null ? prenda : espejada),
      herramientas,
    );
  await editar(foto);
  expect(fotoOrientada).not.toHaveBeenCalled();
  await editar(espejarAMano(foto));
  expect(fotoOrientada.mock.calls).toEqual([[espejada, prenda.photoRef]]);
});

it('si no se pudo acomodar la foto, no se guarda nada', async () => {
  const { guardar, orientar, photos } = placard();
  orientar.mockRejectedValueOnce(new Error('no se pudo leer'));
  await expect(guardar(cargada('izquierda'))).rejects.toThrow('no se pudo leer');
  expect(photos.save).not.toHaveBeenCalled();
});

describe('en la ficha', () => {
  it('espejar y girar no cambian ningún dato ni disparan otro análisis', () => {
    const antes = cargada('derecha');
    const { foto, ...despues } = run(antes, { type: 'espejar' }, { type: 'girar' });
    expect({ ...despues, foto: antes.foto }).toEqual(antes);
    expect(foto).not.toEqual(antes.foto);
    const [derecha, izquierda] = [cargada('derecha'), cargada('izquierda')]; // tampoco si se dio vuelta sola
    expect(sameFields(izquierda.draft, derecha.draft)).toBe(true);
  });

  it('solo se acomoda lo que es un calzado, para la IA y para la persona', () => {
    const conCategoria = run(
      createFormState(undefined),
      { type: 'openSheet', id: 'tipo' },
      { type: 'editSheet', draft: { ...createFormState(undefined).draft, category: 'abajo' } },
      { type: 'commitSheet' },
      analizada('izquierda'),
    );
    expect(conCategoria.foto.seDioVueltaSola).toBe(false);
    expect(run(createFormState(undefined), NUEVA, analizada('izquierda', { category: 'arriba' })).foto.seDioVueltaSola).toBe(false);
  });

  it('al volver a editar, una ya decidida no se da vuelta sola', () => {
    const { draft } = cargada('derecha');
    const inicial = { ...draft, category: draft.category!, colorHex: draft.color!.hex, colorName: draft.color!.name };
    const reabierta = createFormState({ ...inicial, secondaryColors: [], seasons: ['verano'] });
    const analisis = { ...analizada('izquierda'), fotoDecidida: true } as GarmentFormAction;
    expect(run(reabierta, { type: 'startAnalysis', newPhoto: false }, analisis).foto.seDioVueltaSola).toBe(false);
  });

  it('después de guardar arranca sin cambios, y el "no" sigue valiendo', () => {
    const { draft } = cargada('derecha');
    const inicial = { ...draft, category: draft.category!, colorHex: draft.color!.hex, colorName: draft.color!.name, secondaryColors: [], seasons: [] };
    const guardada = run(cargada('izquierda'), { type: 'deshacerVuelta' }, { type: 'girar' }, { type: 'saved', initial: inicial });
    expect(guardada.foto).toMatchObject({ orientacion: { espejada: false, giros: 0 }, laMovio: false, dijoQueNo: true });
    expect(run(guardada, analizada('izquierda')).foto.seDioVueltaSola).toBe(false);
  });
});
