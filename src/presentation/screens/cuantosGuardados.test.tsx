import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, createElement } from 'react';
import { createRoot, type TestInstance } from 'test-renderer';
import { AsyncStorageAccesoriosEnOutfitsRepository } from '../../data/repositories/AsyncStorageAccesoriosEnOutfitsRepository';
import { AsyncStorageSavedOutfitRepository } from '../../data/repositories/AsyncStorageSavedOutfitRepository';
import type { Garment } from '../../domain/entities/Garment';
import type { Outfit } from '../../domain/entities/Outfit';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import type { GarmentRepository } from '../../domain/repositories/GarmentRepository';
import { NO_PREFERENCES } from '../../domain/services/outfitPreferences';
import { DIECISIETE, PLACARD, SETENTA_Y_UNO } from '../../domain/testing/guardados';
import { GetAccesoriosEnOutfits } from '../../domain/usecases/GetAccesoriosEnOutfits';
import { GetGarments } from '../../domain/usecases/GetGarments';
import { GetSavedOutfits } from '../../domain/usecases/GetSavedOutfits';
import { LimpiarGuardados } from '../../domain/usecases/LimpiarGuardados';
import { SetAccesoriosEnOutfits } from '../../domain/usecases/SetAccesoriosEnOutfits';
import { ToggleSavedOutfit } from '../../domain/usecases/ToggleSavedOutfit';
import { notifyDataChanged } from '../state/dataVersion';
import { useGloboDeGuardados } from '../hooks/useGloboDeGuardados';
import { OutfitsScreen } from './OutfitsScreen';
import { SavedOutfitsScreen } from './SavedOutfitsScreen';

// Las dos pestañas de verdad y el globito de la barra, abiertos a la vez como en la app, sobre lo escrito en el teléfono. No se dibuja lo que no lleva números.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../../core/di/container', () => ({ container: {} })); // se llena en cada test
jest.mock('../state/deckFeedback', () => ({ deckFeedback: { record: () => null, undo: () => null, expire: () => undefined } }));
jest.mock('../hooks/useReferente', () => ({ useReferente: () => null }));
jest.mock('../components/HeaderActions', () => ({ HeaderActions: () => null }));
jest.mock('../components/OutfitExplanationModal', () => ({ OutfitExplanationModal: () => null }));
jest.mock('../components/armar/FotoFundida', () => ({
  FotoFundida: (props: object) => jest.requireActual('react').createElement('Foto', props),
}));
jest.mock('../components/outfits/StyleCarousel', () => ({ StyleCarousel: () => null }));
jest.mock('../components/outfits/StyleDetailCard', () => ({ StyleDetailCard: () => null }));
jest.mock('../components/outfits/StyleVariantsSection', () => ({ StyleVariantsSection: () => null }));
jest.mock('../components/saved/SavedOutfitCard', () => ({
  SavedOutfitCard: (props: object) => jest.requireActual('react').createElement('Tarjeta', props),
}));
jest.mock('../theme/ThemeProvider', () => ({
  useTheme: () => ({ scheme: 'light', colors: jest.requireActual('../../core/theme/palettes').lightPalette }),
}));
jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ navigate: () => undefined, push: () => undefined, setParams: () => undefined }),
}));
jest.mock('expo-router/js-tabs', () => ({ useBottomTabBarHeight: () => 49 }));
jest.mock('expo-haptics', () => ({ impactAsync: async () => undefined, ImpactFeedbackStyle: {} }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 20, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: () => null, Path: () => null }));
jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: ({ children }: { children: unknown }) => children,
  GestureDetector: ({ children }: { children: unknown }) => children,
  usePanGesture: () => null,
}));
// Con movimiento reducido la carta se va en el momento: no hay animaciones que esperar.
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

const IDEA: Outfit = {
  id: 'idea',
  garments: PLACARD.slice(5, 7),
  matchPercent: 90,
  title: 'Azul con celeste',
  summary: '',
  description: '',
  explanation: { description: '' } as Outfit['explanation'],
};
/** La misma con calzado: esas llevan accesorios. */
const CON_CALZADO: Outfit = { ...IDEA, garments: [...IDEA.garments, PLACARD.find(({ category }) => category === 'calzado')!] };
const GORRA: Garment = {
  ...PLACARD[0],
  id: 'gorra',
  name: 'Gorra negra',
  category: 'accesorio',
  subtipo: 'gorra',
  colorName: 'Negro',
  colorHex: '#26262B',
  seasons: ['verano', 'entretiempo', 'invierno'],
};
const INVITACION = 'Sumá más prendas a tu placard para recibir combinaciones nuevas.';

/** Lo que contesta el servidor cada vez que se lee el placard. */
const leer = jest.fn<Promise<Garment[]>, []>();
let cerrar: () => Promise<void> = async () => undefined;

const escritos = async (): Promise<SavedOutfit[]> => JSON.parse((await AsyncStorage.getItem('placard.savedOutfits.ana')) ?? '[]');

const Globo = () => createElement('Globo', useGloboDeGuardados());

interface Opciones {
  esElDeLaCuenta?: boolean;
  guardados?: SavedOutfit[];
  idea?: Outfit;
}

async function abrir({ esElDeLaCuenta = true, guardados = SETENTA_Y_UNO, idea = IDEA }: Opciones = {}) {
  await AsyncStorage.setItem('placard.savedOutfits.ana', JSON.stringify(guardados));
  const ana = async () => 'ana';
  const accesorios = new AsyncStorageAccesoriosEnOutfitsRepository();
  const repository = new AsyncStorageSavedOutfitRepository(ana);
  const prendas = { getAll: leer } as unknown as GarmentRepository;
  Object.assign(jest.requireMock('../../core/di/container').container, {
    getGarments: new GetGarments(prendas),
    getSavedOutfits: new GetSavedOutfits(repository),
    toggleSavedOutfit: new ToggleSavedOutfit(repository),
    limpiarGuardados: new LimpiarGuardados(repository, prendas, ana, esElDeLaCuenta),
    getStyleMatches: { execute: async () => [] },
    getAccesoriosEnOutfits: new GetAccesoriosEnOutfits(accesorios),
    setAccesoriosEnOutfits: new SetAccesoriosEnOutfits(accesorios),
    gestoDelMazo: { falta: async () => false, anotar: async () => undefined },
    suggestOutfits: { conLoAprendido: async () => ({ outfits: [idea], preferences: NO_PREFERENCES }) },
  });
  const raices = { outfits: createRoot(), guardados: createRoot(), globo: createRoot() };
  cerrar = () => act(async () => Object.values(raices).forEach((raiz) => raiz.unmount()));
  await act(async () => {
    raices.outfits.render(<OutfitsScreen />);
    raices.guardados.render(<SavedOutfitsScreen />);
    raices.globo.render(<Globo />);
  });

  const buscar = (donde: keyof typeof raices, cumple: (una: TestInstance) => boolean) => raices[donde].container.queryAll(cumple);
  const texto = (una: TestInstance): string => una.children.map((hijo) => (typeof hijo === 'string' ? hijo : texto(hijo))).join('');
  const etiquetas = (donde: keyof typeof raices) => buscar(donde, ({ props }) => props.accessibilityLabel).map(({ props }) => String(props.accessibilityLabel));
  const tocar = (donde: keyof typeof raices, cual: string) =>
    act(async () => {
      const botones = buscar(donde, ({ props }) => props.accessibilityRole === 'button');
      botones.find((una) => (una.props.accessibilityLabel ?? texto(una)) === cual)!.props.onClick({ nativeEvent: {} });
    });
  return {
    tocar,
    /** El globito de la pestaña: lo que se ve y lo que lee VoiceOver. */
    globo: () => {
      const [{ props }] = buscar('globo', ({ type }) => type === 'Globo');
      return [props.tabBarBadge, props.tabBarAccessibilityLabel];
    },
    fotosDeLaCarta: () => buscar('outfits', ({ type }) => type === 'Foto').map(({ props }) => props.foto.id),
    carta: () => etiquetas('outfits').find((una) => una.endsWith('% match')),
    interruptor: () => buscar('outfits', ({ props }) => props.accessibilityRole === 'switch')[0],
    /** Pasa la única idea y lee el final del mazo. */
    finalDelMazo: async () => {
      if (etiquetas('outfits').includes('Otra idea')) await tocar('outfits', 'Otra idea');
      return buscar('outfits', (una) => una.type === 'Animada' && texto(una).endsWith(INVITACION)).map(texto).at(-1);
    },
    filtros: () => etiquetas('guardados').filter((una) => /^(Todos|Tuyos|Por color|Por estilo)/.test(una)),
    enElFiltro: (etiqueta: string) => texto(buscar('guardados', ({ props }) => props.accessibilityLabel === etiqueta)[0]),
    dice: (donde: keyof typeof raices, que: string) => texto(raices[donde].container).includes(que),
    quitar: (id: string) =>
      act(async () => {
        const [una] = buscar('guardados', ({ type, props }) => type === 'Tarjeta' && props.view.saved.id === id);
        una.props.onRemove(una.props.view);
      }),
  };
}
/** Las próximas lecturas del placard no contestan hasta llamar a lo que devuelve. */
function frenar() {
  const esperan: (() => void)[] = [];
  leer.mockImplementation(async () => {
    await new Promise<void>((resolve) => esperan.push(resolve));
    return PLACARD;
  });
  return () =>
    act(async () => {
      leer.mockImplementation(async () => PLACARD);
      esperan.forEach((seguir) => seguir());
    });
}

beforeEach(async () => {
  await AsyncStorage.clear();
  leer.mockReset().mockImplementation(async () => PLACARD);
});
afterEach(() => cerrar());

const SIN_NUMEROS = ['Todos', 'Tuyos', 'Por color', 'Por estilo'];

it('con 71 guardados y 54 sin prendas, el globito, el final del mazo y "Todos" dicen 17, y en el teléfono quedan esos', async () => {
  const pantalla = await abrir();
  expect(pantalla.globo()).toEqual([17, 'Guardados, 17 outfits guardados']);
  await expect(pantalla.finalDelMazo()).resolves.toBe(`Guardaste 17. ${INVITACION}`);
  expect(pantalla.filtros()).toEqual(['Todos: 17 outfits', 'Tuyos: 4 outfits', 'Por color: 5 outfits', 'Por estilo: 4 outfits']);
  expect(pantalla.enElFiltro('Todos: 17 outfits')).toBe('17Todos');
  expect(pantalla.dice('guardados', '17 outfits guardados')).toBe(true);
  await expect(escritos()).resolves.toEqual(DIECISIETE);
  expect(leer).toHaveBeenCalledTimes(4); // una por pestaña, la del globito y una sola limpieza
});

it('los tres ya dicen 17 aunque los otros 54 sigan escritos', async () => {
  const pantalla = await abrir({ esElDeLaCuenta: false });
  await expect(escritos()).resolves.toHaveLength(71);
  expect(pantalla.globo()).toEqual([17, 'Guardados, 17 outfits guardados']);
  await expect(pantalla.finalDelMazo()).resolves.toBe(`Guardaste 17. ${INVITACION}`);
  expect(pantalla.filtros()[0]).toBe('Todos: 17 outfits');
});

it('mientras carga el placard no se ve ningún número, y después aparece el que es', async () => {
  const seguir = frenar();
  const pantalla = await abrir();
  expect(pantalla.globo()).toEqual([undefined, 'Guardados']);
  await expect(pantalla.finalDelMazo()).resolves.toBe(INVITACION);
  expect(pantalla.filtros()).toEqual(SIN_NUMEROS);
  expect(pantalla.enElFiltro('Todos')).toBe('Todos');
  expect(pantalla.dice('guardados', 'outfits guardados')).toBe(false);
  await expect(escritos()).resolves.toEqual(SETENTA_Y_UNO);

  await seguir();
  await expect(pantalla.finalDelMazo()).resolves.toBe(`Guardaste 17. ${INVITACION}`);
  expect(pantalla.filtros()[0]).toBe('Todos: 17 outfits');
  await expect(escritos()).resolves.toEqual(DIECISIETE);
});

it('sin conexión no se borra nada ni se dice 0, y "Reintentar" lo resuelve', async () => {
  leer.mockRejectedValue(new Error('sin conexión'));
  const pantalla = await abrir();
  expect(pantalla.globo()).toEqual([undefined, 'Guardados']);
  expect(pantalla.filtros()).toEqual(SIN_NUMEROS);
  expect(pantalla.dice('guardados', 'No pudimos cargar tus guardados')).toBe(true);
  await expect(escritos()).resolves.toEqual(SETENTA_Y_UNO);

  leer.mockResolvedValue(PLACARD);
  await pantalla.tocar('guardados', 'Reintentar');
  expect(pantalla.globo()).toEqual([17, 'Guardados, 17 outfits guardados']);
  expect(pantalla.filtros()[0]).toBe('Todos: 17 outfits');
  await expect(escritos()).resolves.toEqual(DIECISIETE);
});

it('si falla una recarga, el número que ya se sabía queda', async () => {
  const pantalla = await abrir();
  leer.mockRejectedValue(new Error('sin conexión'));
  await act(async () => notifyDataChanged());
  expect(pantalla.globo()).toEqual([17, 'Guardados, 17 outfits guardados']);
  expect(pantalla.filtros()[0]).toBe('Todos: 17 outfits');
});

it('"Deshacer" lo repone en su lugar, aunque mientras tanto se hayan borrado los que no tenían prendas', async () => {
  leer.mockResolvedValueOnce(PLACARD).mockResolvedValueOnce(PLACARD).mockResolvedValueOnce(PLACARD).mockRejectedValueOnce(new Error('sin conexión')); // la primera limpieza falla
  const pantalla = await abrir();
  await pantalla.quitar('vivo-10');
  expect(pantalla.filtros()[0]).toBe('Todos: 16 outfits');
  await act(async () => notifyDataChanged()); // vuelve a cargar, y ahora sí limpia
  await expect(escritos()).resolves.toHaveLength(16);
  await pantalla.tocar('guardados', 'Deshacer: volver a guardar el outfit');
  await expect(escritos()).resolves.toEqual(DIECISIETE);
  expect(pantalla.globo()).toEqual([17, 'Guardados, 17 outfits guardados']);
});

it('sin guardados no hay globito, y con uno lo dice en singular', async () => {
  const pantalla = await abrir({ guardados: [] });
  expect(pantalla.globo()).toEqual([undefined, 'Guardados']);
  await pantalla.tocar('outfits', 'Guardar outfit');
  expect(pantalla.globo()).toEqual([1, 'Guardados, 1 outfit guardado']);
});

describe('el botón "Accesorios"', () => {
  const con = (lleva: boolean) => [...CON_CALZADO.garments.map(({ id }) => id), ...(lleva ? [GORRA.id] : [])];
  const cambiar = (pantalla: Awaited<ReturnType<typeof abrir>>) => act(async () => pantalla.interruptor().props.onClick({ nativeEvent: {} }));
  beforeEach(() => leer.mockImplementation(async () => [...PLACARD, GORRA]));

  it('arranca prendido, y guardar guarda los accesorios que se ven', async () => {
    const pantalla = await abrir({ guardados: [], idea: CON_CALZADO });
    expect(pantalla.interruptor().props.accessibilityState.checked).toBe(true);
    expect(pantalla.fotosDeLaCarta()).toEqual(con(true));
    const nombres = CON_CALZADO.garments.map(({ name }) => name).join(', ');
    expect(pantalla.carta()).toBe(`Azul con celeste. ${nombres}. Con gorra. 90% match`);
    await pantalla.tocar('outfits', 'Guardar outfit');
    await expect(escritos()).resolves.toMatchObject([{ id: 'idea', accesorioIds: ['gorra'] }]);
  });

  it('apagado no se ven ni se guardan, y al volver a abrir sigue apagado', async () => {
    await cambiar(await abrir({ guardados: [], idea: CON_CALZADO }));
    await cerrar();
    const pantalla = await abrir({ guardados: [], idea: CON_CALZADO });
    expect(pantalla.interruptor().props.accessibilityState.checked).toBe(false);
    expect(pantalla.fotosDeLaCarta()).toEqual(con(false));
    await pantalla.tocar('outfits', 'Guardar outfit');
    const [guardado] = await escritos();
    expect(guardado).not.toHaveProperty('accesorioIds');
  });
});
