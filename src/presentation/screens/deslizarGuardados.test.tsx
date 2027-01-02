import { act } from 'react';
import { Dimensions, FlatList, StyleSheet } from 'react-native';
import { createRoot, type TestInstance } from 'test-renderer';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import { DIECISIETE, PLACARD } from '../../domain/testing/guardados';
import { DetalleDeGuardadoScreen } from './DetalleDeGuardadoScreen';
import { SavedOutfitsScreen } from './SavedOutfitsScreen';

// Guardados y el detalle de verdad, con gestos de mentira.
let mockParams: Record<string, string> = {};
let mockGuardados: SavedOutfit[] = [];
let mockReducido = true;
const mockIr = { push: jest.fn(), dismissTo: jest.fn(), navigate: jest.fn(), setParams: jest.fn(), back: jest.fn(), canGoBack: () => true };
const mockNavigation = { isFocused: () => true };
const mockVibrar = jest.fn();
const mockPlacard = new Map(PLACARD.map((garment) => [garment.id, garment]));

jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  useLocalSearchParams: () => mockParams,
  useNavigation: () => mockNavigation,
  useRouter: () => mockIr,
}));
jest.mock('../hooks/useGuardadosVivos', () => ({
  useGuardadosVivos: () => ({
    saved: mockGuardados,
    vivos: mockGuardados,
    total: mockGuardados.length,
    wardrobe: mockPlacard,
    status: 'ready',
    reload: () => undefined,
  }),
}));
jest.mock('../state/savedOutfits', () => ({ toggleSavedOutfit: jest.fn(), restoreSavedOutfit: jest.fn() }));
jest.mock('../components/armar/vibracion', () => ({ vibrarSuave: () => mockVibrar() }));
jest.mock('../components/HeaderActions', () => ({ HeaderActions: () => null }));
jest.mock('../components/saved/SavedOutfitCard', () => ({
  SavedOutfitCard: (props: object) => jest.requireActual('react').createElement('Tarjeta', props),
}));
jest.mock('../components/saved/HojaPorQue', () => ({
  HojaPorQue: (props: object) => jest.requireActual('react').createElement('Hoja', props),
}));
jest.mock('../components/armar/FotoFundida', () => ({ FotoFundida: () => null }));
jest.mock('../components/armar/MiniaturaDeOutfit', () => ({
  MiniaturaDeOutfit: (props: object) => jest.requireActual('react').createElement('Miniatura', props),
}));
jest.mock('../theme/ThemeProvider', () => ({
  useTheme: () => ({ scheme: 'light', colors: jest.requireActual('../../core/theme/palettes').lightPalette }),
}));
jest.mock('expo-haptics', () => ({ impactAsync: async () => undefined, ImpactFeedbackStyle: {} }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 20, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: () => null, Path: () => null }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: 'Animada', Text: 'Animada', createAnimatedComponent: (componente: unknown) => componente },
  Easing: { out: () => null, quad: null, cubic: null },
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => mockReducido,
  useSharedValue: () => ({ get: () => 0, set: () => undefined }),
  withTiming: (valor: unknown) => valor,
}));

let cerrar: () => Promise<void> = async () => undefined;
beforeEach(() => {
  jest.clearAllMocks();
  mockGuardados = DIECISIETE;
  mockReducido = true;
});
afterEach(() => cerrar());

async function dibujar(pantalla: React.ReactElement) {
  const root = createRoot();
  cerrar = () => act(async () => root.unmount());
  await act(async () => root.render(pantalla));
  const buscar = (cumple: (una: TestInstance) => boolean) => root.container.queryAll(cumple);
  const texto = (una: TestInstance): string => una.children.map((hijo) => (typeof hijo === 'string' ? hijo : texto(hijo))).join('');
  const conEtiqueta = (etiqueta: RegExp) => buscar(({ props }) => etiqueta.test(props.accessibilityLabel ?? ''))[0];
  return {
    buscar,
    conEtiqueta,
    dice: (que: string) => texto(root.container).includes(que),
    tocar: (una: TestInstance) => act(async () => una.props.onClick({ nativeEvent: {} })),
    boton: (cual: string) => buscar(({ props }) => props.accessibilityRole === 'button').find((una) => (una.props.accessibilityLabel ?? texto(una)) === cual)!,
  };
}

describe('entre filtros', () => {
  const ALTO = 300;
  /** El dedo va de `desde` a `hasta`: pasa por las vistas como en el teléfono, primero de afuera hacia adentro y después al revés. */
  async function deslizar(donde: TestInstance, dx: number, dy = 0) {
    const camino: TestInstance[] = [];
    for (let una: TestInstance | null = donde; una; una = una.parent) camino.push(una);
    const evento = (x: number, y: number, antes: [number, number], t: number) => ({
      nativeEvent: { touches: [{}], changedTouches: [{}] },
      touchHistory: {
        indexOfSingleActiveTouch: 0,
        numberActiveTouches: 1,
        mostRecentTimeStamp: t,
        touchBank: [{ touchActive: true, startPageX: 200, startPageY: ALTO, startTimeStamp: 1, currentPageX: x, currentPageY: y, currentTimeStamp: t, previousPageX: antes[0], previousPageY: antes[1], previousTimeStamp: t - 16 }],
      },
      persist: () => undefined,
    });
    await act(async () => {
      const empieza = evento(200, ALTO, [200, ALTO], 1);
      for (const una of [...camino].reverse()) {
        una.props.onTouchStartCapture?.(empieza);
        una.props.onStartShouldSetResponderCapture?.(empieza);
      }
      for (const una of camino) una.props.onTouchStart?.(empieza);
      const [medioX, medioY] = [200 + dx / 4, ALTO + dy / 4];
      const mueve = evento(medioX, medioY, [200, ALTO], 17);
      const quien = [...camino].reverse().find((una) => una.props.onMoveShouldSetResponderCapture?.(mueve));
      if (!quien) return;
      quien.props.onResponderGrant(mueve);
      const sigue = evento(200 + dx, ALTO + dy, [medioX, medioY], 33);
      quien.props.onResponderMove(sigue);
      quien.props.onResponderRelease(sigue);
    });
  }

  async function abrir() {
    const pantalla = await dibujar(<SavedOutfitsScreen />);
    const elegido = () =>
      pantalla.buscar(({ props }) => props.accessibilityState?.selected === true).map(({ props }) => props.accessibilityLabel.split(':')[0])[0];
    return { ...pantalla, elegido, tarjeta: () => pantalla.buscar(({ type }) => type === 'Tarjeta')[0] };
  }

  beforeEach(() => {
    mockParams = {};
  });

  it('a la izquierda avanza, a la derecha vuelve y en los extremos frena', async () => {
    const { tarjeta, elegido } = await abrir();
    await deslizar(tarjeta(), 120);
    expect(elegido()).toBe('Todos');
    expect(mockVibrar).not.toHaveBeenCalled();
    for (const esperado of ['Tuyos', 'Por color', 'Por estilo', 'Por estilo']) {
      await deslizar(tarjeta(), -120);
      expect(elegido()).toBe(esperado);
    }
    expect(mockVibrar).toHaveBeenCalledTimes(3);
    await deslizar(tarjeta(), 120);
    expect(elegido()).toBe('Por color');
  });

  it('si empieza sobre los filtros o el encabezado no cambia nada, y el próximo sobre las tarjetas sí', async () => {
    const { conEtiqueta, buscar, tarjeta, elegido } = await abrir();
    await deslizar(conEtiqueta(/^Por color/), -120);
    await deslizar(buscar(({ props }) => props.accessibilityRole === 'header')[0], -120);
    expect(elegido()).toBe('Todos');
    await deslizar(tarjeta(), -120);
    expect(elegido()).toBe('Tuyos');
  });

  it('al cambiar, la lista vuelve arriba de todo; en un extremo no se mueve', async () => {
    const subir = jest.spyOn(FlatList.prototype, 'scrollToOffset');
    const { tarjeta } = await abrir();
    await deslizar(tarjeta(), 120);
    expect(subir).not.toHaveBeenCalled();
    await deslizar(tarjeta(), -120);
    expect(subir.mock.calls).toEqual([[{ offset: 0, animated: false }]]);
    subir.mockRestore();
  });

  it('deslizar hacia arriba no cambia de filtro, y tocar uno también vibra', async () => {
    const { conEtiqueta, tarjeta, elegido, tocar } = await abrir();
    await deslizar(tarjeta(), -60, -200);
    expect(elegido()).toBe('Todos');
    await tocar(conEtiqueta(/^Por estilo/));
    expect(elegido()).toBe('Por estilo');
    expect(mockVibrar).toHaveBeenCalledTimes(1);
  });

  it('desde un filtro vacío también se desliza', async () => {
    mockGuardados = DIECISIETE.filter(({ propioDesde }) => propioDesde === undefined);
    const { buscar, tarjeta, elegido, dice } = await abrir();
    await deslizar(tarjeta(), -120);
    expect(dice('Todavía no armaste ninguno')).toBe(true);
    await deslizar(buscar(({ props }) => props.accessibilityRole === 'header').at(-1)!, -120);
    expect(elegido()).toBe('Por color');
  });
});

describe('entre outfits', () => {
  const [ANCHO, PASO] = [343, 343 + 24]; // un iPhone de 375
  beforeEach(() => jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 375, height: 667, scale: 2, fontScale: 1 }));
  afterEach(() => jest.restoreAllMocks());
  const DEL_MAZO = DIECISIETE.filter(({ styleId, propioDesde, referente }) => styleId === null && !propioDesde && !referente).map(({ id }) => id);

  async function abrir(id: string, filtro = 'color') {
    mockParams = { id, filtro };
    const pantalla = await dibujar(<DetalleDeGuardadoScreen />);
    await act(async () =>
      pantalla.buscar(({ props }) => props.alwaysBounceVertical === false && props.onLayout)[0].props.onLayout({ nativeEvent: { layout: { height: 530 } } }),
    );
    const lienzo = () => pantalla.buscar(({ props }) => props.snapToInterval && props.onScrollBeginDrag)[0];
    const en = (lugar: number) => ({ nativeEvent: { contentOffset: { x: lugar * PASO, y: 0 }, contentSize: { width: 99999, height: 320 }, layoutMeasurement: { width: ANCHO, height: 320 } } });
    /** El dedo lo lleva hasta ahí; `frena` en falso lo deja moviéndose. */
    const llevar = (lugar: number, frena = true) =>
      act(async () => {
        lienzo().props.onScrollBeginDrag(en(lugar));
        lienzo().props.onScroll(en(lugar));
        if (!frena) return;
        lienzo().props.onScrollEndDrag(en(lugar));
        lienzo().props.onMomentumScrollEnd(en(lugar));
      });
    /** El lienzo mide lo suyo y queda en ese lugar: la lista decide cuáles dibuja. */
    const asentar = (lugar: number) =>
      act(async () => {
        lienzo().props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: ANCHO, height: 320 } } });
        lienzo().props.onContentSizeChange?.(99999, 320);
        lienzo().props.onScroll({ ...en(lugar), timeStamp: 1 });
        await new Promise((resolve) => setTimeout(resolve, 200));
      });
    /** Los lienzos dibujados: si cada uno se lee o no. */
    const dibujados = () =>
      pantalla.buscar(({ props }) => StyleSheet.flatten(props.style)?.width === ANCHO && /^(auto|no-hide-descendants)$/.test(props.importantForAccessibility ?? '')).map(({ props }) => props.importantForAccessibility === 'auto');
    const miniaturas = () => pantalla.buscar(({ props }) => / de \d+$/.test(props.accessibilityLabel ?? ''));
    return {
      ...pantalla,
      llevar,
      asentar,
      dibujados,
      cuenta: () => pantalla.conEtiqueta(/^Outfit$/).props.accessibilityValue.text.split(',')[0],
      contador: () => pantalla.conEtiqueta(/^Outfit$/),
      miniaturas,
      elegida: () => miniaturas().findIndex(({ props }) => props.accessibilityState.selected),
      explicado: () => pantalla.buscar(({ type }) => type === 'Hoja')[0].props,
    };
  }

  it('sigue el orden del filtro, y al frenar cambian la cuenta, la miniatura y los botones', async () => {
    const detalle = await abrir(DEL_MAZO[0]);
    expect(DEL_MAZO.length).toBeGreaterThan(2);
    expect(detalle.cuenta()).toBe(`1 de ${DEL_MAZO.length}`);
    for (const [lugar, id] of DEL_MAZO.entries()) {
      if (lugar > 0) await detalle.llevar(lugar);
      expect(detalle.cuenta()).toBe(`${lugar + 1} de ${DEL_MAZO.length}`);
      expect(detalle.elegida()).toBe(lugar);
      await detalle.tocar(detalle.boton('Cambiar algo'));
      expect(mockIr.push).toHaveBeenLastCalledWith({ pathname: '/armar-outfit', params: { desde: id } });
    }
  });

  it('con cada uno cambian el título y el porcentaje', async () => {
    const detalle = await abrir('vivo-0', 'todos');
    expect(detalle.conEtiqueta(/% match$/)).toBeDefined();
    await detalle.llevar(2); // uno propio, con su nombre
    expect(detalle.contador().props.accessibilityValue.text).toBe('3 de 17, Para el sábado');
    await detalle.llevar(5); // a este le falta una prenda
    expect(detalle.dice('Incompleto')).toBe(true);
    expect(detalle.conEtiqueta(/% match$/)).toBeUndefined();
  });

  it.each([true, false])('tocar una miniatura lleva el lienzo hasta ahí (con "reducir movimiento" en %s)', async (reducido) => {
    mockReducido = reducido;
    const detalle = await abrir(DEL_MAZO[0]);
    const mover = jest.spyOn(FlatList.prototype, 'scrollToOffset');
    await detalle.tocar(detalle.miniaturas()[2]);
    expect(mover).toHaveBeenLastCalledWith({ offset: 2 * PASO, animated: !reducido });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 200))); // se asienta
    expect(detalle.cuenta()).toBe(`3 de ${DEL_MAZO.length}`);
    expect(detalle.elegida()).toBe(2);
  });

  it('tocar una prenda muestra su nombre, y al pasar de outfit se cierra', async () => {
    const detalle = await abrir(DEL_MAZO[0]);
    const prenda = PLACARD.find(({ id }) => id === DIECISIETE[0].garmentIds[0])!;
    const etiqueta = () => detalle.buscar(({ props }) => /^Ver la ficha de/.test(props.accessibilityLabel ?? '')).length;
    await detalle.tocar(detalle.boton(prenda.name));
    expect(etiqueta()).toBe(1);
    await detalle.llevar(1);
    expect(etiqueta()).toBe(0);
    await detalle.llevar(0);
    expect(etiqueta()).toBe(0); // al volver sigue cerrada
  });

  it('a mitad del movimiento, los botones usan el que se ve', async () => {
    const detalle = await abrir(DEL_MAZO[0]);
    await detalle.llevar(1, false);
    expect(detalle.cuenta()).toBe(`1 de ${DEL_MAZO.length}`); // todavía no frenó
    await detalle.tocar(detalle.boton('Cambiar algo'));
    expect(mockIr.push).toHaveBeenLastCalledWith({ pathname: '/armar-outfit', params: { desde: DEL_MAZO[1] } });

    await detalle.llevar(2, false);
    await detalle.tocar(detalle.boton('Por qué combina'));
    expect(detalle.explicado()).toMatchObject({ visible: true, view: { saved: { id: DEL_MAZO[2] } } });

    await detalle.llevar(0, false);
    await detalle.tocar(detalle.conEtiqueta(/^Quitar de guardados/));
    expect(mockIr.dismissTo).toHaveBeenLastCalledWith({ pathname: '/guardados', params: { quitar: DEL_MAZO[0] } });
  });

  it('VoiceOver pasa de outfit desde la cuenta, sin dar la vuelta, y solo lee el que se ve', async () => {
    const detalle = await abrir(DEL_MAZO[0]);
    const pasar = (actionName: string) => act(async () => detalle.contador().props.onAccessibilityAction({ nativeEvent: { actionName } }));
    await pasar('decrement');
    expect(detalle.cuenta()).toBe(`1 de ${DEL_MAZO.length}`);
    await pasar('increment');
    expect(detalle.cuenta()).toBe(`2 de ${DEL_MAZO.length}`);
    await detalle.asentar(1);
    expect(detalle.dibujados().length).toBeGreaterThan(1);
    expect(detalle.dibujados().filter(Boolean)).toHaveLength(1);
  });

  it('con 200 guardados se dibujan solo el que se ve y dos de cada lado', async () => {
    mockGuardados = Array.from({ length: 200 }, (_, i) => ({ ...DIECISIETE[0], id: `muchos-${i}` }));
    const detalle = await abrir('muchos-100');
    expect(detalle.cuenta()).toBe('101 de 200');
    await detalle.asentar(100);
    expect(detalle.dibujados()).toEqual([false, false, true, false, false]);
  });
});
