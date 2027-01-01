import { act } from 'react';
import { AccessibilityInfo, Alert } from 'react-native';
import { createRoot, type TestInstance } from 'test-renderer';
import { InMemoryGarmentRepository } from '../../data/repositories/InMemoryGarmentRepository';
import type { Garment, NewGarment } from '../../domain/entities/Garment';
import type { ModeloEncontrado, RespuestaAlModelo } from '../../domain/entities/ModeloDeCalzado';
import { ModeloError } from '../../domain/repositories/ModeloDeCalzadoRepository';
import { ReconocerCalzado } from '../../domain/usecases/ReconocerCalzado';
import { UpdateGarment } from '../../domain/usecases/UpdateGarment';
import type { OpcionDeMenu } from '../components/looks/MenuDeFoto';
import { reconocerAlGuardar } from '../state/modeloDeCalzado';
import { EditGarmentScreen } from './EditGarmentScreen';

const RODEO = 'Nike SB Dunk Low Rodeo';
const DUDOSA: ModeloEncontrado = { resultado: 'dudosa', nombre: RODEO, respuesta: null };
const SEGURA: ModeloEncontrado = { ...DUDOSA, resultado: 'segura' };
const NADA: ModeloEncontrado = { resultado: 'nada', nombre: null, respuesta: null };
const DE_LA_IA = { nombreAMano: false, modelo: null };
const SIN_COPIAS = { dejar: async () => undefined, quitar: async () => undefined };

let mockId = '';
jest.mock('../../core/di/container', () => ({ container: {} })); // cada test lo llena con lo suyo
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: mockId }),
  useNavigation: () => ({ isFocused: () => true }),
  useRouter: () => ({ canGoBack: () => true, back: () => undefined, push: () => undefined }),
  usePreventRemove: () => undefined,
}));
jest.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'ana', sex: null } }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 20, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-native-reanimated', () => {
  const animacion = { duration: () => undefined };
  return {
    __esModule: true,
    default: { View: 'Animada', Text: 'Animada' },
    FadeIn: animacion,
    FadeInDown: animacion,
    FadeInUp: animacion,
    FadeOutDown: animacion,
    FadeOutUp: animacion,
    useReducedMotion: () => false,
  };
});
jest.mock('../outfits/outfitsTheme', () => ({ useOutfitsTheme: () => ({ scheme: 'light', reducedMotion: true }) }));
jest.mock('../theme/ThemeProvider', () => ({
  useTheme: () => ({ scheme: 'light', colors: jest.requireActual('../../core/theme/palettes').lightPalette }),
}));
jest.mock('../components/armar/FotoEnLienzo', () => ({ FotoEnLienzo: () => null }));
jest.mock('../components/garmentForm/AnalyzingEffects', () => ({ ScanLine: () => null, ValuePlaceholder: () => null }));
jest.mock('../components/garmentForm/OpenSheet', () => ({ OpenSheet: () => null }));
jest.mock('../components/looks/MenuDeFoto', () => ({
  MenuDeFoto: (props: object) => jest.requireActual('react').createElement('Menu', props),
}));
jest.mock('../hooks/useSePuedeGuardarDetalle', () => ({ useSePuedeGuardarDetalle: () => true }));
jest.mock('../hooks/usePhotoPicker', () => ({ usePhotoPicker: () => ({ pick: async () => 'file:///cache/otra.jpg', error: null }) }));
jest.mock('../hooks/useCategoryDetection', () => ({
  useCategoryDetection: () => ({ detect: async () => ({ status: 'ok', detection: null }), retrying: false, available: true }),
}));
jest.mock('../hooks/useBackgroundRemoval', () => ({
  useBackgroundRemoval: () => ({ review: null, removing: false, available: false, notice: null, start: async () => undefined, dismiss: () => undefined }),
}));

let cerrar: () => Promise<void> = async () => undefined;

/** La ficha de verdad, sobre un placard en memoria. `encontrado` es lo que devuelve la búsqueda, y `yaBuscada` si ya se había hecho. */
async function abrir(encontrado: ModeloEncontrado | ModeloError, opciones: Partial<NewGarment> & { yaBuscada?: boolean } = {}) {
  const { yaBuscada = false, ...cambios } = opciones;
  const garments = new InMemoryGarmentRepository(async () => 'ana');
  const prenda = await garments.add({
    name: 'Zapatilla',
    category: 'calzado',
    colorHex: '#7B5B3F',
    colorName: 'Marrón',
    secondaryColors: [],
    seasons: ['verano'],
    sporty: false,
    classic: false,
    photoRef: 'foto.jpg',
    ...cambios,
  });
  let guardado = yaBuscada && !(encontrado instanceof ModeloError) ? encontrado : null;
  let llega: () => void = () => undefined;
  const buscar = jest.fn(async (_id: string) => {
    await new Promise<void>((resolve) => (llega = resolve));
    if (encontrado instanceof ModeloError) throw encontrado;
    return (guardado = encontrado);
  });
  const responder = jest.fn(async (_id: string, respuesta: RespuestaAlModelo) => void (guardado = guardado && { ...guardado, respuesta }));
  Object.assign(jest.requireMock('../../core/di/container').container, {
    getGarment: { execute: (id: string) => garments.getById(id) },
    updateGarment: new UpdateGarment(garments, { save: async (uri: string) => uri, remove: async () => undefined }),
    reconocerCalzado: new ReconocerCalzado(garments, { get: async () => guardado, buscar, responder }, SIN_COPIAS),
    getSession: { subscribe: () => () => undefined },
    orientacionDelCalzado: {
      estaDecidida: async () => true,
      dijoQueNo: async () => false,
      anotarQueNo: async () => undefined,
      anotarAcomodada: async () => undefined,
    },
    detectGarmentColor: { execute: async () => null },
    completarDatosDePrendas: { fotoOrientada: async () => undefined },
  });
  mockId = prenda.id;

  const root = createRoot();
  cerrar = () => act(async () => root.unmount());
  await act(async () => root.render(<EditGarmentScreen />));
  const buscarNodos = (cumple: (una: TestInstance) => boolean) => root.container.queryAll(cumple);
  const conEtiqueta = (etiqueta: string) => buscarNodos(({ props }) => props.accessibilityLabel === etiqueta)[0];
  const dice = (texto: string) => JSON.stringify(root.container.toJSON()).includes(texto);
  const delMenu = (): OpcionDeMenu[] => buscarNodos(({ type }) => type === 'Menu').flatMap(({ props }) => props.opciones);
  const tocar = (una: TestInstance) => act(async () => una.props.onClick({ nativeEvent: {} }));
  const boton = (texto: string) =>
    buscarNodos(({ props }) => props.accessibilityRole === 'button').find((una) => JSON.stringify(una.toJSON()).includes(texto))!;
  return {
    prenda,
    buscar,
    responder,
    dice,
    pregunta: () => dice(`¿Son las ${RODEO}?`),
    ahora: async () => (await garments.getById(prenda.id)) as Garment,
    boton,
    tocar: (etiqueta: string) => tocar(conEtiqueta(etiqueta)),
    apretar: (texto: string) => tocar(boton(texto)),
    escribir: async (nombre: string) => {
      const campo = conEtiqueta('Nombre');
      if (!campo) await tocar(buscarNodos(({ props }) => String(props.accessibilityLabel).startsWith('Nombre: '))[0]);
      await act(async () => conEtiqueta('Nombre').props.onChangeText(nombre));
    },
    deLMenu: (texto: string) => delMenu().find((una) => una.texto === texto),
    elegir: (texto: string) => act(async () => delMenu().find((una) => una.texto === texto)?.onPress()),
    llegar: () => act(async () => llega()),
    recienCargada: () => act(async () => void reconocerAlGuardar('ana', prenda, DE_LA_IA)),
  };
}

afterEach(() => cerrar());

describe('el nombre cambia solo con la ficha abierta', () => {
  it('se ve el nuevo, sin cambios por guardar', async () => {
    const ficha = await abrir(SEGURA);
    await ficha.recienCargada();
    expect(ficha.deLMenu('Reconocer modelo')).toBeUndefined(); // ya se está buscando
    await ficha.llegar();
    expect(ficha.dice(`Nombre: ${RODEO}`)).toBe(true);
    expect(ficha.dice('Guardar cambios')).toBe(false);
  });

  it('lo que la persona está escribiendo queda, y al guardar vale lo suyo', async () => {
    const ficha = await abrir(SEGURA);
    await ficha.recienCargada();
    await ficha.escribir('Las del rec');
    await ficha.llegar();
    expect(ficha.dice('Las del rec')).toBe(true);
    await ficha.apretar('Guardar cambios');
    expect((await ficha.ahora()).name).toBe('Las del rec');
  });

  it('si la búsqueda queda en duda, la pregunta aparece sin reabrirla', async () => {
    const ficha = await abrir(DUDOSA);
    await ficha.recienCargada();
    expect(ficha.pregunta()).toBe(false);
    await ficha.llegar();
    expect(ficha.pregunta()).toBe(true);
  });
});

describe('"¿Son las …?"', () => {
  it('Sí: pone el nombre en el momento, sin guardar ni perder las demás ediciones, y avisa', async () => {
    const ficha = await abrir(DUDOSA, { yaBuscada: true });
    expect(ficha.pregunta()).toBe(true);
    await ficha.tocar('Espejar');
    await ficha.tocar('Sí, ponerle ese nombre');
    expect(await ficha.ahora()).toMatchObject({ name: RODEO, photoRef: 'foto.jpg' });
    expect(ficha.dice(`Nombre: ${RODEO}`)).toBe(true);
    expect([ficha.pregunta(), ficha.dice('Nombre cambiado'), ficha.dice('Guardar cambios')]).toEqual([false, true, true]);
    expect(ficha.responder.mock.calls).toEqual([[ficha.prenda.id, 'si']]);
  });

  it('Sí: también se ve si es el nombre con el que se abrió la ficha', async () => {
    const ficha = await abrir(DUDOSA, { name: RODEO });
    await ficha.escribir('Las rojas');
    await ficha.apretar('Guardar cambios');
    await ficha.elegir('Reconocer modelo');
    await ficha.llegar();
    await ficha.tocar('Sí, ponerle ese nombre');
    expect([(await ficha.ahora()).name, ficha.pregunta(), ficha.dice(RODEO), ficha.dice('Las rojas')]).toEqual([RODEO, false, true, false]);
  });

  it('No: se va y queda el nombre que tenía', async () => {
    const ficha = await abrir(DUDOSA, { yaBuscada: true });
    await ficha.tocar('No, dejarle el que tiene');
    expect([ficha.pregunta(), (await ficha.ahora()).name]).toEqual([false, 'Zapatilla']);
    expect(ficha.responder.mock.calls).toEqual([[ficha.prenda.id, 'no']]);
  });

  it('escribir otro nombre la esconde; guardarlo cuenta como un No', async () => {
    const ficha = await abrir(DUDOSA, { yaBuscada: true });
    await ficha.escribir('Las del rec');
    expect(ficha.pregunta()).toBe(false);
    expect(ficha.responder).not.toHaveBeenCalled();
    await ficha.escribir('Zapatilla');
    expect(ficha.pregunta()).toBe(true);
    await ficha.escribir('Las del rec');
    await ficha.apretar('Guardar cambios');
    expect(ficha.pregunta()).toBe(false);
    expect(ficha.responder.mock.calls).toEqual([[ficha.prenda.id, 'no']]);
    expect((await ficha.ahora()).name).toBe('Las del rec');
  });

  it('VoiceOver se entera de la pregunta', async () => {
    const anunciar = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions).mockClear();
    await abrir(DUDOSA, { yaBuscada: true });
    expect(anunciar.mock.calls.map(([texto]) => texto)).toContain(`¿Son las ${RODEO}? Podés contestar debajo del nombre.`);
  });
});

describe('"Reconocer modelo"', () => {
  it('está solo en un calzado con foto que no se buscó', async () => {
    expect((await abrir(NADA)).deLMenu('Reconocer modelo')).toBeDefined();
    await cerrar();
    expect((await abrir(NADA, { category: 'arriba' })).deLMenu('Reconocer modelo')).toBeUndefined();
    await cerrar();
    expect((await abrir(NADA, { photoRef: null })).deLMenu('Reconocer modelo')).toBeUndefined();
    await cerrar();
    expect((await abrir(NADA, { yaBuscada: true })).deLMenu('Reconocer modelo')).toBeUndefined();
  });

  it('se nota que busca sin bloquear nada, y con un resultado siempre pregunta', async () => {
    const ficha = await abrir(SEGURA);
    await ficha.elegir('Reconocer modelo');
    expect(ficha.dice('Buscando el modelo…')).toBe(true);
    expect(ficha.deLMenu('Reconocer modelo')).toBeUndefined();
    expect(ficha.boton('¿Con qué la combino?').props.accessibilityState).toEqual({ disabled: false });
    await ficha.llegar();
    expect([ficha.dice('Buscando el modelo…'), ficha.pregunta(), (await ficha.ahora()).name]).toEqual([false, true, 'Zapatilla']);
  });

  it.each([
    [NADA, {}, 'No encontramos el modelo', false],
    [SEGURA, { name: `Mis ${RODEO}` }, 'El nombre ya dice el modelo', false],
    [new ModeloError('limite'), {}, 'No quedan búsquedas por hoy', true],
    [new ModeloError('error'), {}, 'No pudimos buscar el modelo', true],
    [new ModeloError('no-disponible'), {}, 'Por ahora no podemos reconocer el modelo', false],
  ])('%j avisa y deja o saca la opción', async (encontrado, cambios, aviso, queda) => {
    const ficha = await abrir(encontrado, cambios);
    await ficha.elegir('Reconocer modelo');
    await ficha.llegar();
    expect(ficha.dice(aviso)).toBe(true);
    expect(ficha.deLMenu('Reconocer modelo') !== undefined).toBe(queda);
  });

  it('con una foto nueva sin guardar no está: se buscaría la de antes', async () => {
    const ficha = await abrir(NADA);
    await ficha.elegir('Galería');
    expect(ficha.deLMenu('Reconocer modelo')).toBeUndefined();
  });
});

describe('"Borrar prenda"', () => {
  const NO_SE_PUDO = 'No pudimos borrar la prenda';
  const sobran = { cuenta: 'ana', outfits: [] };

  /** Abre la ficha y confirma el borrado. */
  async function borrar(execute: () => Promise<boolean>, quitar: () => Promise<boolean>) {
    const ficha = await abrir(NADA);
    const limpiarGuardados = { alBorrar: jest.fn(async () => sobran), quitar: jest.fn(quitar) };
    Object.assign(jest.requireMock('../../core/di/container').container, { deleteGarment: { execute }, limpiarGuardados });
    const preguntar = jest.spyOn(Alert, 'alert').mockImplementation((_titulo, _detalle, botones) => botones?.at(-1)?.onPress?.());
    await ficha.elegir('Borrar prenda');
    preguntar.mockRestore();
    expect(limpiarGuardados.alBorrar).toHaveBeenCalledWith(ficha.prenda.id);
    return { ficha, quitar: limpiarGuardados.quitar };
  }

  it('se lleva los guardados que se quedan sin ninguna; que eso falle no dice que no se pudo borrar', async () => {
    const { ficha, quitar } = await borrar(async () => true, () => Promise.reject(new Error('disco lleno')));
    expect(quitar).toHaveBeenCalledWith(sobran);
    expect(ficha.dice(NO_SE_PUDO)).toBe(false);
  });

  it('si falla el borrado lo dice, y no toca los guardados', async () => {
    const { ficha, quitar } = await borrar(() => Promise.reject(new Error('sin conexión')), async () => true);
    expect(ficha.dice(NO_SE_PUDO)).toBe(true);
    expect(quitar).not.toHaveBeenCalled();
  });
});
