import AsyncStorage from '@react-native-async-storage/async-storage';
import { act } from 'react';
import { Dimensions, FlatList, ScrollView, StyleSheet } from 'react-native';
import { createRoot, type TestInstance } from 'test-renderer';
import { AsyncStorageAccesoriosEnOutfitsRepository } from '../../data/repositories/AsyncStorageAccesoriosEnOutfitsRepository';
import { AsyncStorageSavedOutfitRepository } from '../../data/repositories/AsyncStorageSavedOutfitRepository';
import type { Garment } from '../../domain/entities/Garment';
import type { Outfit } from '../../domain/entities/Outfit';
import type { Referente } from '../../domain/entities/Referente';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import type { GarmentRepository } from '../../domain/repositories/GarmentRepository';
import { NO_PREFERENCES } from '../../domain/services/outfitPreferences';
import { garment } from '../../domain/testing/catorcePrendas';
import { GetAccesoriosEnOutfits } from '../../domain/usecases/GetAccesoriosEnOutfits';
import { GetGarments } from '../../domain/usecases/GetGarments';
import { GetSavedOutfits } from '../../domain/usecases/GetSavedOutfits';
import { GetStyleMatches } from '../../domain/usecases/GetStyleMatches';
import { LimpiarGuardados } from '../../domain/usecases/LimpiarGuardados';
import { SetAccesoriosEnOutfits } from '../../domain/usecases/SetAccesoriosEnOutfits';
import { ToggleSavedOutfit } from '../../domain/usecases/ToggleSavedOutfit';
import { AIRE_DEL_ENCABEZADO } from '../components/outfits/medidasDelMazo';
import { ALREADY_SAVED_MESSAGE } from '../outfits/deckSave';
import { notifyDataChanged } from '../state/dataVersion';
import { OutfitsScreen } from './OutfitsScreen';

// Outfits de verdad, con "Por estilo" y sus reglas, sobre lo escrito en el teléfono. Las fotos y los gestos son de mentira.
let mockParams: Record<string, string> = {};
let mockEnfocada = true;
let mockBarras = { arriba: 47, abajo: 83 }; // las de un iPhone con muesca; la de abajo, con la barra de pestañas
let mockReferente: Referente | null = null;
const mockIr = { navigate: jest.fn(), push: jest.fn(), setParams: jest.fn() };
const mockPausar = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../../core/di/container', () => ({ container: {} })); // se llena en cada test
jest.mock('../state/deckFeedback', () => ({ deckFeedback: { record: () => null, undo: () => null, expire: () => undefined } }));
jest.mock('../state/fondosDeFotos', () => ({ pausarFondos: (pausa: boolean) => mockPausar(pausa) }));
jest.mock('../hooks/useReferente', () => ({ useReferente: (id: string | null) => (id === null ? null : mockReferente) }));
jest.mock('../components/HeaderActions', () => ({ HeaderActions: () => null }));
jest.mock('../components/OutfitExplanationModal', () => ({ OutfitExplanationModal: () => null }));
jest.mock('../components/armar/FotoFundida', () => ({
  FotoFundida: (props: object) => jest.requireActual('react').createElement('Foto', props),
}));
jest.mock('../theme/ThemeProvider', () => ({
  useTheme: () => ({ scheme: 'light', colors: jest.requireActual('../../core/theme/palettes').lightPalette }),
}));
jest.mock('expo-router', () => ({
  useIsFocused: () => mockEnfocada,
  useLocalSearchParams: () => mockParams,
  useRouter: () => mockIr,
}));
jest.mock('expo-router/js-tabs', () => ({ useBottomTabBarHeight: () => mockBarras.abajo }));
jest.mock('expo-haptics', () => ({
  impactAsync: async () => undefined,
  selectionAsync: async () => undefined,
  ImpactFeedbackStyle: {},
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: mockBarras.arriba, bottom: 34, left: 0, right: 0 }) }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: () => null, Path: () => null }));
jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: ({ children }: { children: unknown }) => children,
  GestureDetector: ({ children }: { children: unknown }) => children,
  usePanGesture: () => null,
}));
jest.mock('react-native-worklets', () => {
  const yaMismo = (algo: (...datos: unknown[]) => void, ...datos: unknown[]) => algo(...datos);
  return { scheduleOnRN: yaMismo, scheduleOnUI: yaMismo };
});
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: 'Animada', Text: 'Animada', createAnimatedComponent: (componente: unknown) => componente },
  Easing: { out: () => null, quad: null, cubic: null },
  cancelAnimation: () => undefined,
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => true,
  useSharedValue: (inicial: unknown) => {
    const { current } = jest.requireActual('react').useRef({ valor: inicial });
    return { get: () => current.valor, set: (valor: unknown) => void (current.valor = valor) };
  },
  withSpring: (valor: unknown) => valor,
  withTiming: (valor: unknown) => valor,
}));

const camiseta = garment('camiseta', 'Camiseta de Boca', 'arriba', ['Azul'], { sporty: true, corte: 'regular' });
const remera = garment('remera', 'Remera negra', 'arriba', ['Negro'], { corte: 'oversize', estampado: 'liso' });
const estampada = garment('estampada', 'Remera estampada', 'arriba', ['Gris'], { corte: 'oversize', estampado: 'grafico' });
const jean = garment('jean', 'Jean baggy', 'abajo', ['Celeste'], { corte: 'baggy' });
const jogger = garment('jogger', 'Jogger negro', 'abajo', ['Negro'], { corte: 'baggy' });
const zapas = garment('zapas', 'Zapatillas blancas', 'calzado', ['Blanco'], { calzadoTipo: 'baja' });
const gorra = garment('gorra', 'Gorra negra', 'accesorio', ['Negro'], { subtipo: 'gorra' });
const STREETWEAR = [remera, estampada, jean, jogger, zapas]; // 2 × 2 × 1

const IDEA: Outfit = {
  id: 'idea',
  garments: [remera, jean, zapas],
  matchPercent: 90,
  title: 'Negro con celeste',
  summary: '',
  description: '',
  explanation: { description: '' } as Outfit['explanation'],
};

let placard: Garment[] = [];
let ideas = async (): Promise<Outfit[]> => [IDEA];
let cerrar: () => Promise<void> = async () => undefined;
const escritos = async (): Promise<SavedOutfit[]> => JSON.parse((await AsyncStorage.getItem('placard.savedOutfits.ana')) ?? '[]');

async function abrir(prendas: Garment[]) {
  placard = prendas;
  const ana = async () => 'ana';
  const accesorios = new AsyncStorageAccesoriosEnOutfitsRepository();
  const guardados = new AsyncStorageSavedOutfitRepository(ana);
  const repository = { getAll: async () => placard } as unknown as GarmentRepository;
  Object.assign(jest.requireMock('../../core/di/container').container, {
    getGarments: new GetGarments(repository),
    getSavedOutfits: new GetSavedOutfits(guardados),
    toggleSavedOutfit: new ToggleSavedOutfit(guardados),
    limpiarGuardados: new LimpiarGuardados(guardados, repository, ana, true),
    getStyleMatches: new GetStyleMatches(repository),
    getAccesoriosEnOutfits: new GetAccesoriosEnOutfits(accesorios),
    setAccesoriosEnOutfits: new SetAccesoriosEnOutfits(accesorios),
    gestoDelMazo: { falta: async () => false, anotar: async () => undefined },
    suggestOutfits: { conLoAprendido: async () => ({ outfits: await ideas(), preferences: NO_PREFERENCES }) },
  });
  const raiz = createRoot();
  cerrar = () => act(async () => raiz.unmount());
  const dibujar = () => act(async () => raiz.render(<OutfitsScreen />));
  await dibujar();

  const buscar = (cumple: (una: TestInstance) => boolean) => raiz.container.queryAll(cumple);
  const texto = (una: TestInstance): string => una.children.map((hijo) => (typeof hijo === 'string' ? hijo : texto(hijo))).join('');
  const nombreDe = (una: TestInstance): string => una.props.accessibilityLabel ?? texto(una);
  const botones = (cual: RegExp) => buscar(({ props }) => props.accessibilityRole === 'button').filter((una) => cual.test(nombreDe(una)));
  const nombres = () => botones(/^(Streetwear|Old Money|Y2K|Techwear|Blokecore), /);
  /** Las cartas dibujadas, la que se ve primero. */
  const cartas = () => buscar(({ props }) => / de \d+$/.test(props.accessibilityLabel ?? '') && props.accessibilityActions);
  const carrusel = () => buscar(({ props }) => props.snapToInterval && props.onScrollBeginDrag)[0];
  return {
    buscar,
    dibujar,
    botones,
    cartas,
    carrusel,
    dice: (que: string) => texto(raiz.container).includes(que),
    tocar: (cual: RegExp) => act(async () => botones(cual)[0].props.onClick({ nativeEvent: {} })),
    estilos: () => nombres().map((una) => nombreDe(una).split(',')[0]),
    elegido: () => nombres().filter(({ props }) => props.accessibilityState.selected).map((una) => nombreDe(una).split(',')[0]),
    interruptores: () => buscar(({ props }) => props.accessibilityRole === 'switch'),
    /** Las fotos que van sobre el papel de un estilo, sin repetir. */
    fotosDelEstilo: () => [...new Set(buscar(({ type, props }) => type === 'Foto' && props.papel).map(({ props }) => props.foto.id as string))].sort(),
    deslizarHasta: (lugar: number) =>
      act(async () => {
        const evento = { nativeEvent: { contentOffset: { x: lugar * carrusel().props.snapToInterval, y: 0 } } };
        carrusel().props.onScrollBeginDrag(evento);
        carrusel().props.onScroll({ nativeEvent: { ...evento.nativeEvent, contentSize: { width: 9999, height: 420 }, layoutMeasurement: { width: 334, height: 420 } } });
        carrusel().props.onMomentumScrollEnd(evento);
      }),
    /** La pantalla quedó deslizada hasta ahí. */
    deslizarLaPantalla: (y: number) =>
      act(async () => {
        const [pantalla] = buscar(({ props }) => props.onScroll && props.onScrollToTop);
        pantalla.props.onScroll({ nativeEvent: { contentOffset: { x: 0, y } } });
      }),
    /** La sección quedó a esa altura del contenido. */
    ubicarLaSeccion: (y: number) =>
      act(async () => {
        const [seccion] = buscar(({ props }) => props.onLayout && StyleSheet.flatten(props.style)?.marginTop === AIRE_DEL_ENCABEZADO);
        seccion.props.onLayout({ nativeEvent: { layout: { x: 0, y, width: 390, height: 900 } } });
      }),
  };
}

/** A qué altura se llevó la pantalla. Las filas se mueven con `x`. */
const mover = ScrollView.prototype.scrollTo as unknown as jest.Mock;
const alturas = () => mover.mock.calls.map(([adonde]) => adonde).filter(({ y }) => y !== undefined);

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  mockParams = {};
  mockEnfocada = true;
  mockReferente = null;
  mockBarras = { arriba: 47, abajo: 83 };
  ideas = async () => [IDEA];
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1 });
});
afterEach(async () => {
  await cerrar();
  jest.restoreAllMocks();
});

describe('el orden de los estilos', () => {
  it('primero el completo, y ese es el que se ve', async () => {
    const pantalla = await abrir([camiseta, jean, zapas]);
    expect(pantalla.estilos()[0]).toBe('Blokecore');
    expect(pantalla.elegido()).toEqual(['Blokecore']);
  });

  it('cargar una prenda actualiza la sección sin mover los estilos; al volver a la pestaña se reordenan, y el que se mira sigue', async () => {
    const pantalla = await abrir([camiseta, jean, zapas]);
    const antes = pantalla.estilos();
    expect(pantalla.botones(/^Streetwear, te falta 1$/)).toHaveLength(1);

    placard = [...placard, remera];
    await act(async () => notifyDataChanged());
    expect(pantalla.botones(/^Streetwear, 1 look$/)).toHaveLength(1);
    expect(pantalla.estilos()).toEqual(antes);

    mockEnfocada = false;
    await pantalla.dibujar();
    expect(pantalla.estilos()).toEqual(antes);
    mockEnfocada = true;
    await pantalla.dibujar();
    expect(pantalla.estilos().slice(0, 2)).toEqual(['Streetwear', 'Blokecore']);
    expect(pantalla.elegido()).toEqual(['Blokecore']);
  });
});

describe('la carta', () => {
  it('el corazón guarda el look con su estilo y los accesorios que se ven, y tocarlo de nuevo lo quita', async () => {
    const pantalla = await abrir([...STREETWEAR, gorra]);
    expect(pantalla.cartas()[0].props.accessibilityLabel).toMatch(/Con gorra\. \d+% match\. 1 de 4$/);
    await pantalla.tocar(/^Guardar outfit: /);
    const [guardado] = await escritos();
    expect(guardado).toMatchObject({ styleId: 'streetwear', accesorioIds: ['gorra'] });
    expect(guardado.garmentIds).toHaveLength(3);

    await pantalla.tocar(/^Quitar de guardados: /);
    await expect(escritos()).resolves.toEqual([]);
  });

  it('un solo interruptor para los dos lugares: cambiar uno cambia el otro, y la carta sigue en el mismo look', async () => {
    const pantalla = await abrir([...STREETWEAR, gorra]);
    await pantalla.deslizarHasta(1);
    const laQueSeVe = () => pantalla.cartas().map(({ props }) => props.accessibilityLabel as string).find((una) => una.endsWith('2 de 4'))!;
    const prendas = laQueSeVe().split('. ')[1];
    const prendidos = () => pantalla.interruptores().map(({ props }) => props.accessibilityState.checked);
    expect(prendidos()).toEqual([true, true]);
    for (const [cual, queda] of [[1, false], [0, true]] as const) {
      await act(async () => pantalla.interruptores()[cual].props.onClick({ nativeEvent: {} }));
      expect(prendidos()).toEqual([queda, queda]);
      expect(pantalla.fotosDelEstilo().includes('gorra')).toBe(queda);
      expect(laQueSeVe().split('. ')[1]).toBe(prendas);
      expect(pantalla.botones(/2 de 4$/)[0].props.accessibilityState.selected).toBe(true);
    }
  });

  it('sin accesorios en el placard, el interruptor no está en ninguno de los dos', async () => {
    const pantalla = await abrir(STREETWEAR);
    expect(pantalla.interruptores()).toHaveLength(0);
  });

  it('mientras se desliza no se miden fotos, y al frenar o al irse sí', async () => {
    const pantalla = await abrir(STREETWEAR);
    mockPausar.mockClear();
    await act(async () => pantalla.carrusel().props.onScrollBeginDrag({}));
    expect(mockPausar).toHaveBeenLastCalledWith(true);
    await pantalla.deslizarHasta(1);
    expect(mockPausar).toHaveBeenLastCalledWith(false);
    await act(async () => pantalla.carrusel().props.onScrollBeginDrag({}));
    expect(mockPausar).toHaveBeenLastCalledWith(true);
    await pantalla.tocar(/^Old Money, /); // se va solo el carrusel: el mazo sigue
    expect(mockPausar).toHaveBeenLastCalledWith(false);
  });

  it('si ya lo armaste vos, avisa y no lo guarda dos veces', async () => {
    const propio = { id: 'propio-1', styleId: null, garmentIds: ['remera', 'jean', 'zapas'], propioDesde: '2026-01-01T00:00:00.000Z' };
    await AsyncStorage.setItem('placard.savedOutfits.ana', JSON.stringify([propio]));
    const pantalla = await abrir([remera, jean, zapas]);
    await pantalla.tocar(/^Guardar outfit: /);
    expect(pantalla.buscar(({ props }) => props.message === ALREADY_SAVED_MESSAGE).length > 0 || pantalla.dice(ALREADY_SAVED_MESSAGE)).toBe(true);
    await expect(escritos()).resolves.toHaveLength(1);
  });

  it('tocar una miniatura lleva la carta a ese look', async () => {
    const pantalla = await abrir(STREETWEAR);
    const correr = jest.spyOn(FlatList.prototype, 'scrollToOffset');
    await pantalla.tocar(/3 de 4$/);
    expect(correr).toHaveBeenLastCalledWith({ offset: 2 * (334 + 12), animated: false });
  });

  it('todos juntos y de vuelta de a uno: la pantalla va al principio de la sección', async () => {
    const pantalla = await abrir(STREETWEAR);
    await pantalla.ubicarLaSeccion(700);
    await pantalla.tocar(/^Ver los 4 juntos$/);
    expect(pantalla.carrusel()).toBeUndefined();
    expect(pantalla.botones(/^Guardar outfit: /)).toHaveLength(4);
    expect(alturas()).toEqual([]);
    // Se mueve con la grilla todavía dibujada: si se achicara antes, la pantalla saltaría.
    let quedaban = 0;
    mover.mockImplementationOnce(() => (quedaban = pantalla.botones(/^Guardar outfit: /).length));
    await pantalla.tocar(/^Ver de a uno$/);
    expect(quedaban).toBe(4);
    expect(alturas()).toEqual([{ y: 700 - 47, animated: false }]);
    expect(pantalla.carrusel()).toBeDefined();
  });

  it('con un solo look no hay miniaturas ni botón', async () => {
    const pantalla = await abrir([remera, jean, zapas]);
    expect(pantalla.cartas()).toHaveLength(1);
    expect(pantalla.botones(/juntos$|, 1 de 1$/)).toHaveLength(0);
  });
});

describe('cuando falta algo', () => {
  it('una etiqueta por cada pieza que falta; la etiqueta y el botón abren cargar prenda', async () => {
    const pantalla = await abrir([jean, zapas]);
    await pantalla.tocar(/^Blokecore, te falta 1$/);
    expect(pantalla.dice('Ya casi tenés Blokecore')).toBe(true);
    expect(pantalla.dice('Con una camiseta de fútbol ya armás 1 look.')).toBe(true);
    expect(pantalla.fotosDelEstilo()).toEqual(['jean', 'zapas']);
    for (const cual of [/^Te falta una camiseta de fútbol$/, /^Cargar una prenda$/]) {
      mockIr.push.mockClear();
      await pantalla.tocar(cual);
      expect(mockIr.push.mock.calls).toEqual([['/add-garment']]);
    }

    placard = [...placard, camiseta];
    await act(async () => notifyDataChanged());
    expect(pantalla.elegido()).toEqual(['Blokecore']);
    expect(pantalla.cartas()[0].props.accessibilityLabel).toMatch(/1 de 1$/);
  });

  it('si falta todo van las tres etiquetas, sin botón ni "Tus prendas"', async () => {
    const pantalla = await abrir([remera, jean, zapas]);
    await pantalla.tocar(/^Old Money, te faltan 3$/);
    expect(pantalla.botones(/^Te falta un/)).toHaveLength(3);
    expect(pantalla.dice('Old Money en 3 prendas')).toBe(true);
    expect(pantalla.botones(/^Cargar una prenda$/)).toHaveLength(0);
    expect(pantalla.dice('Tus prendas')).toBe(false);
  });
});

it('"Tus prendas" muestra cada una, y tocarla abre su ficha', async () => {
  const pantalla = await abrir(STREETWEAR);
  expect(pantalla.dice('5 prendas')).toBe(true);
  await pantalla.tocar(/^Jogger negro$/);
  expect(mockIr.push).toHaveBeenLastCalledWith({ pathname: '/garment/[id]', params: { id: 'jogger' } });
});

describe('llegar desde Inspiración', () => {
  /** Se viste liso: la remera estampada no va con él. */
  const LISO = { id: 'liso', nombre: 'Liso', graphics: 'solo-liso', prendasClave: [] } as unknown as Referente;

  it('elige el estilo, baja hasta la sección y usa solo las prendas que van con el referente', async () => {
    mockParams = { estilo: 'streetwear', referente: 'liso' };
    mockReferente = LISO;
    const pantalla = await abrir([camiseta, ...STREETWEAR]);
    expect(pantalla.elegido()).toEqual(['Streetwear']);
    expect(mockIr.setParams).toHaveBeenCalledWith({ estilo: undefined, referente: undefined });
    expect(alturas()).toEqual([]); // todavía no se sabe dónde está
    await pantalla.ubicarLaSeccion(700);
    expect(alturas()).toEqual([{ y: 700 - 47, animated: false }]);

    mockParams = {};
    await pantalla.dibujar();
    expect(pantalla.fotosDelEstilo()).toEqual(['jean', 'jogger', 'remera', 'zapas']);
    expect(pantalla.botones(/^Streetwear, 2 looks$/)).toHaveLength(1);

    // Otro estilo vuelve a usar todo el placard, y al volver a este también.
    await pantalla.tocar(/^Blokecore, /);
    await pantalla.tocar(/^Streetwear, 4 looks$/);
    expect(pantalla.fotosDelEstilo()).toContain('estampada');
  });

  it('si las ideas todavía cargan, espera a que la sección quede en su lugar', async () => {
    let llegaron: (outfits: Outfit[]) => void = () => undefined;
    ideas = () => new Promise((listo) => (llegaron = listo));
    mockParams = { estilo: 'streetwear' };
    const pantalla = await abrir(STREETWEAR);
    await pantalla.ubicarLaSeccion(200);
    expect(alturas()).toEqual([]);
    await act(async () => llegaron([IDEA]));
    await pantalla.ubicarLaSeccion(700);
    expect(alturas()).toEqual([{ y: 700 - 47, animated: false }]);
  });

  it('con la pantalla ya abierta también baja', async () => {
    const pantalla = await abrir([camiseta, ...STREETWEAR]);
    await pantalla.ubicarLaSeccion(700);
    mockParams = { estilo: 'techwear' };
    await pantalla.dibujar();
    expect(pantalla.elegido()).toEqual(['Techwear']);
    expect(alturas()).toEqual([{ y: 700 - 47, animated: false }]);
  });
});

it('tocar el encabezado baja hasta la sección', async () => {
  const pantalla = await abrir(STREETWEAR);
  await pantalla.ubicarLaSeccion(700);
  await pantalla.tocar(/^Bajar hasta los estilos$/);
  expect(alturas()).toEqual([{ y: 700 - 47, animated: false }]);
});

describe('si cambia el alto de lo de arriba', () => {
  it('mirando la sección, se sigue viendo lo mismo; mirando el mazo, la pantalla no se mueve', async () => {
    const pantalla = await abrir([jean, zapas]);
    await pantalla.ubicarLaSeccion(300);
    await pantalla.deslizarLaPantalla(300 - 47 + 120);
    await pantalla.ubicarLaSeccion(700); // apareció el mazo
    expect(alturas()).toEqual([{ y: 700 - 47 + 120, animated: false }]);

    mover.mockClear();
    await pantalla.deslizarLaPantalla(0);
    await pantalla.ubicarLaSeccion(300);
    expect(alturas()).toEqual([]);
  });
});

it.each([
  ['390×844', { width: 390, height: 844 }, { arriba: 47, abajo: 83 }, 10 + 56],
  ['iPhone SE', { width: 375, height: 667 }, { arriba: 20, abajo: 49 }, 10 + 3 + 20],
])('en %s, debajo del mazo y sus botones queda lugar para el encabezado', async (_, ventana, barras, encabezado) => {
  mockBarras = barras;
  jest.spyOn(Dimensions, 'get').mockReturnValue({ ...ventana, scale: 2, fontScale: 1 });
  const pantalla = await abrir(STREETWEAR);
  const bajo = ventana.height < 700;
  // El mazo entero: la carta con los bordes de atrás y el aire de arriba.
  const [mazo] = pantalla.buscar(({ props }) => {
    const estilo = StyleSheet.flatten(props.style);
    return estilo?.marginTop === (bajo ? 4 : 10) && estilo.height > 300 && estilo.width > 250;
  });
  const { height, marginTop } = StyleSheet.flatten(mazo.props.style);
  const arriba = barras.arriba + 88 + (bajo ? 4 : 8) * 2;
  const botones = (bajo ? 10 : 14) + 68;
  const queda = ventana.height - barras.abajo - arriba - marginTop - height - botones;
  expect(queda).toBeGreaterThanOrEqual(encabezado);
  expect(queda).toBeLessThan(encabezado + 12);
});
