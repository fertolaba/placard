import { act } from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { createRoot, type TestInstance } from 'test-renderer';
import type { FotoCandidata } from '../../domain/entities/VersionReferente';
import { ElegirFotosScreen } from './ElegirFotosScreen';

let mockFotos: FotoCandidata[] = [];
let mockVentana = { width: 375, height: 667, scale: 2, fontScale: 1 };
let mockMarcadas: string[] = [];
const mockDibujos: string[] = []; // cada vez que se dibuja una imagen, su dirección
const mockArmar = jest.fn(async (_fotos: readonly string[]) => null);

jest.mock('../../core/di/container', () => ({
  container: {
    getCandidatasReferente: {
      execute: async () => ({ fotos: mockFotos, puedeBuscarMas: true }),
      buscarMas: async () => ({ fotos: mockFotos, puedeBuscarMas: false }),
    },
  },
}));
jest.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ user: null }) }));
jest.mock('../state/versionesReferente', () => ({
  useVersionPersonal: () => ({ version: null, armando: false, armar: mockArmar, volverALaOriginal: async () => null }),
  versionesSnapshot: () => ({ versiones: new Map([['Q1', { looks: mockMarcadas.map((url) => ({ url })) }]]), fallidas: new Map() }),
}));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'Q1', nombre: 'Rosalía' }),
  useNavigation: () => ({ isFocused: () => false }),
  useRouter: () => ({ canGoBack: () => true, back: () => undefined }),
}));
jest.mock('expo-haptics', () => ({ impactAsync: async () => undefined, ImpactFeedbackStyle: {} }));
jest.mock('expo-image', () => ({
  Image: (props: { source: { uri: string } }) => {
    mockDibujos.push(props.source.uri);
    return jest.requireActual('react').createElement('Imagen', props);
  },
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 20, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-native-reanimated', () => ({ __esModule: true, default: { View: 'Vacio' }, useReducedMotion: () => false }));
jest.mock('../hooks/usePulso', () => ({ usePulso: () => null }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockVentana }));

type Medida = [ancho: number, alto: number];
const VERTICAL: Medida = [1000, 1500];
const CUADRADA: Medida = [900, 900];
const HORIZONTAL: Medida = [1200, 900];
const VISIBLE = 500; // el alto de lo que se desliza, entre la barra de arriba y el botón
const candidatas = (cuantas: number): FotoCandidata[] =>
  Array.from({ length: cuantas }, (_, i) => ({ id: `${i + 1}`, url: `url-${i + 1}`, miniatura: `mini-${i + 1}`, paginaUrl: 'pagina', sitio: 'GQ' }));

let cerrar: () => Promise<void> = async () => undefined;

/** La pantalla de verdad. Las fotos cargan cuando el test lo dice. */
async function abrir() {
  const root = createRoot();
  cerrar = () => act(async () => root.unmount());
  const buscar = (cumple: (una: TestInstance) => boolean) => root.container.queryAll(cumple);
  const hacer = (algo: () => unknown) => act(async () => void (await algo()));
  const dibujar = () => hacer(() => root.render(<ElegirFotosScreen />));
  const lista = () => buscar(({ props }) => props.onScroll)[0];
  const imagenes = () => buscar(({ type }) => type === 'Imagen');
  const cargando = () => imagenes().filter(({ props }) => props.onLoad);
  const dice = (donde: TestInstance, texto: string) => JSON.stringify(donde.toJSON()).includes(texto);
  const boton = (texto: string) => buscar(({ props }) => props.accessibilityRole === 'button').find((una) => dice(una, texto));
  const tarjetas = () =>
    buscar(({ props }) => props.accessibilityRole === 'imagebutton').map((una) => {
      const { left, top, width, height } = StyleSheet.flatten(una.props.style);
      const [imagen] = una.queryAll(({ type }) => type === 'Imagen');
      const { uri }: { uri: string } = imagen.props.source;
      return { url: uri, etiqueta: String(una.props.accessibilityLabel), lugar: { left, top, width, height }, imagen, una };
    });
  await dibujar();
  return {
    dibujar,
    cargando: () => cargando().map(({ props }) => props.source.uri as string),
    tarjetas,
    vacios: () => buscar(({ type }) => type === 'Vacio').map(({ props }) => StyleSheet.flatten(props.style)),
    boton,
    dice: (texto: string) => dice(root.container, texto),
    tocar: (url: string) => hacer(() => tarjetas().find((una) => una.url === url)?.una.props.onClick({ nativeEvent: {} })),
    apretar: (texto: string) => hacer(() => boton(texto)?.props.onClick({ nativeEvent: {} })),
    /** `contenido`: el alto de todo lo que se desliza. */
    deslizar: (y: number, contenido = 100_000) =>
      hacer(() =>
        lista().props.onScroll({
          nativeEvent: { contentOffset: { x: 0, y }, layoutMeasurement: { width: 375, height: VISIBLE }, contentSize: { width: 375, height: contenido } },
        }),
      ),
    piso: () => StyleSheet.flatten(lista().props.contentContainerStyle).minHeight as number,
    cargar: (url: string, [width, height]: Medida) =>
      hacer(() => cargando().find(({ props }) => props.source.uri === url)?.props.onLoad({ source: { width, height } })),
    fallar: (url: string) => hacer(() => cargando().find(({ props }) => props.source.uri === url)?.props.onError({ error: '404' })),
  };
}
type Pantalla = Awaited<ReturnType<typeof abrir>>;

async function cargarTodas(pantalla: Pantalla, medida: (url: string) => Medida = () => VERTICAL) {
  for (let [url] = pantalla.cargando(); url; [url] = pantalla.cargando()) await pantalla.cargar(url, medida(url));
}
const lugares = (pantalla: Pantalla) => pantalla.tarjetas().map(({ url, lugar }) => ({ url, lugar }));

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'queueMicrotask', 'nextTick'] });
  mockFotos = candidatas(6);
  mockVentana = { width: 375, height: 667, scale: 2, fontScale: 1 };
  mockMarcadas = [];
  mockDibujos.length = 0;
  mockArmar.mockClear();
});
afterEach(async () => {
  await cerrar();
  jest.useRealTimers();
});

it('verticales, cuadradas y horizontales: cada tarjeta tiene la proporción de su foto, que la llena sin fondo detrás', async () => {
  const pantalla = await abrir();
  const medidas: Record<string, Medida> = { 'url-1': VERTICAL, 'url-2': CUADRADA, 'url-3': HORIZONTAL };
  await cargarTodas(pantalla, (url) => medidas[url] ?? VERTICAL);
  const tarjetas = pantalla.tarjetas();
  expect(tarjetas).toHaveLength(6);
  for (const { url, lugar, imagen, una } of tarjetas) {
    const [ancho, alto] = medidas[url] ?? VERTICAL;
    expect(Math.abs((lugar.width * alto) / ancho - lugar.height)).toBeLessThanOrEqual(0.5);
    expect(imagen.props.contentFit).toBe('cover');
    expect(una.queryAll(({ type }) => type === 'Imagen')).toHaveLength(1);
  }
});

it('una más angosta que 1:2 se recorta apenas, y más de abajo que de arriba', async () => {
  const pantalla = await abrir();
  await pantalla.cargar('url-1', [500, 1500]);
  const [{ lugar, imagen }] = pantalla.tarjetas();
  expect(lugar.height).toBe(lugar.width * 2);
  expect(imagen.props.contentPosition).toEqual({ left: '50%', top: '20%' });
});

it('la tarjeta aparece cuando se sabe cuánto mide su foto, y mientras tanto hay lugares vacíos que no saltan', async () => {
  let llegan: () => void = () => undefined;
  const fotos = mockFotos;
  const { container } = jest.requireMock('../../core/di/container');
  const respuesta = new Promise((resolve) => (llegan = () => resolve({ fotos, puedeBuscarMas: true })));
  jest.spyOn(container.getCandidatasReferente, 'execute').mockReturnValueOnce(respuesta);
  const pantalla = await abrir();
  const esperando = pantalla.vacios();
  expect(esperando).toHaveLength(6);
  expect(new Set(esperando.map(({ height }) => height)).size).toBeGreaterThan(3);
  expect(pantalla.dice('Buscando fotos para elegir')).toBe(true);

  await act(async () => llegan());
  expect(pantalla.dice('Buscando fotos para elegir')).toBe(false);
  expect(pantalla.dice('No pudimos')).toBe(false);
  expect(pantalla.vacios()).toEqual(esperando);
  expect(pantalla.tarjetas()).toEqual([]);

  await pantalla.cargar('url-1', HORIZONTAL);
  expect(pantalla.tarjetas().map(({ url }) => url)).toEqual(['url-1']);
  expect(pantalla.vacios()).toHaveLength(5);
});

it('una foto que no carga no deja hueco, y ninguna de las puestas se mueve', async () => {
  const pantalla = await abrir();
  await pantalla.cargar('url-1', VERTICAL);
  await pantalla.cargar('url-3', CUADRADA);
  const antes = lugares(pantalla);
  expect(antes.map(({ url }) => url)).toEqual(['url-1']);
  await pantalla.fallar('url-2');
  expect(pantalla.cargando()).toContain('mini-2');
  await pantalla.fallar('mini-2');
  expect(lugares(pantalla)[0]).toEqual(antes[0]);
  expect(lugares(pantalla)[1]).toEqual({ url: 'url-3', lugar: { left: 173, top: 0, width: 161, height: 161 } });
  await cargarTodas(pantalla);
  expect(pantalla.tarjetas().map(({ etiqueta }) => etiqueta)).toEqual([1, 2, 3, 4, 5].map((orden) => `Foto ${orden} de 5 de Rosalía`));
});

it('si no carga ninguna, lo dice y se puede reintentar', async () => {
  mockFotos = candidatas(2);
  const pantalla = await abrir();
  for (const url of ['url-1', 'mini-1', 'url-2', 'mini-2']) await pantalla.fallar(url);
  expect(pantalla.vacios()).toEqual([]);
  expect(pantalla.dice('No pudimos cargar las fotos')).toBe(true);
  await pantalla.apretar('Reintentar');
  await cargarTodas(pantalla);
  expect(pantalla.tarjetas()).toHaveLength(2);
});

it('"Buscar más fotos" suma abajo sin mover las que estaban ni perder la selección, y vuelve a aparecer solo con todas puestas', async () => {
  const pantalla = await abrir();
  expect(pantalla.boton('Buscar más fotos')).toBeUndefined();
  await cargarTodas(pantalla, (url) => (url === 'url-2' ? HORIZONTAL : VERTICAL));
  await pantalla.tocar('url-4');
  await pantalla.tocar('url-1');
  const antes = lugares(pantalla);

  mockFotos = candidatas(9);
  await pantalla.apretar('Buscar más fotos');
  expect(lugares(pantalla)).toEqual(antes);
  expect(pantalla.cargando()).toEqual(['url-7', 'url-8', 'url-9']);
  expect(pantalla.vacios()).toHaveLength(3);
  await cargarTodas(pantalla, () => CUADRADA);
  expect(lugares(pantalla)).toHaveLength(9);
  expect(lugares(pantalla).slice(0, 6)).toEqual(antes);
  const elegidas = pantalla.tarjetas().filter(({ etiqueta }) => etiqueta.includes('Elegida'));
  expect(elegidas.map(({ etiqueta }) => etiqueta)).toEqual(['Foto 1 de 9 de Rosalía. Elegida, número 2', 'Foto 4 de 9 de Rosalía. Elegida, número 1']);
});

it('estando al final, si se van lugares vacíos el contenido no termina antes de lo que se ve; al subir, se suelta', async () => {
  mockFotos = candidatas(20);
  const pantalla = await abrir();
  const contenido = 2700;
  await pantalla.deslizar(contenido - VISIBLE, contenido);
  for (const { id } of mockFotos.slice(-3)) {
    await pantalla.fallar(`url-${id}`);
    await pantalla.fallar(`mini-${id}`);
  }
  expect(pantalla.piso()).toBe(contenido);
  await pantalla.deslizar(1000, contenido);
  expect(pantalla.piso()).toBeGreaterThanOrEqual(1000 + VISIBLE);
  expect(pantalla.piso()).toBeLessThan(contenido);
});

it('VoiceOver avisa que hay más fotos cuando entra una, no antes', async () => {
  const anuncio = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions).mockClear(); // ya viene simulado
  const avisos = () => anuncio.mock.calls.map(([texto]) => texto).filter((texto) => texto.startsWith('Hay más fotos'));
  const pantalla = await abrir();
  await cargarTodas(pantalla);
  mockFotos = candidatas(8);
  await pantalla.apretar('Buscar más fotos');
  for (const url of ['url-7', 'mini-7']) await pantalla.fallar(url);
  expect(avisos()).toEqual([]);
  await pantalla.cargar('url-8', VERTICAL);
  expect(avisos()).toHaveLength(1);
});

it('una marcada que nunca contesta sale sola, y se puede armar con las demás', async () => {
  mockMarcadas = ['url-1', 'url-2', 'url-3', 'url-4'];
  const pantalla = await abrir();
  for (const url of ['url-1', 'url-2', 'url-3', 'url-5', 'url-6']) await pantalla.cargar(url, VERTICAL);
  await act(async () => jest.advanceTimersByTime(29_000));
  expect(pantalla.cargando()).toEqual(['url-4']);
  await act(async () => jest.advanceTimersByTime(1000));
  expect(pantalla.cargando()).toEqual(['mini-4']);
  expect(pantalla.boton('Buscar más fotos')).toBeUndefined();
  await act(async () => jest.advanceTimersByTime(30_000));
  expect(pantalla.cargando()).toEqual([]);
  expect(pantalla.boton('Buscar más fotos')).toBeDefined();
  await pantalla.apretar('Armar su estilo (3)');
  expect(mockArmar).toHaveBeenCalledWith(['1', '2', '3']);
});

it('las que venían marcadas se comprueban primero, y con ellas ya se puede armar', async () => {
  mockFotos = candidatas(80);
  mockMarcadas = ['url-78', 'url-70', 'url-75'];
  const pantalla = await abrir();
  expect(pantalla.cargando()).toEqual(['url-70', 'url-75', 'url-78', 'url-1']);
  await pantalla.apretar('Armar su estilo');
  expect(mockArmar).not.toHaveBeenCalled();
  for (const url of ['url-70', 'url-75', 'url-78']) await pantalla.cargar(url, VERTICAL);
  await pantalla.apretar('Armar su estilo (3)');
  expect(mockArmar).toHaveBeenCalledWith(['78', '70', '75']);
});

it('con 80 fotos se cargan y se dibujan las que están cerca, y al tocar una se dibuja solo esa', async () => {
  mockFotos = candidatas(80);
  const pantalla = await abrir();
  expect(pantalla.cargando()).toHaveLength(4);
  await cargarTodas(pantalla);
  const primeras = pantalla.tarjetas();
  expect(primeras.length).toBeLessThan(25);
  expect(pantalla.vacios()).toEqual([]); // los que faltan están lejos: no laten

  mockDibujos.length = 0;
  await pantalla.tocar('url-2');
  expect(new Set(mockDibujos)).toEqual(new Set(['url-2']));

  mockDibujos.length = 0;
  await pantalla.deslizar(200); // todavía en el mismo tramo
  expect(mockDibujos).toEqual([]);

  for (let y = 0; y < 9_600; y += 300) { // 40 filas de 254: el final de la lista
    await pantalla.deslizar(y);
    await cargarTodas(pantalla);
    expect(pantalla.tarjetas().length).toBeLessThan(35);
  }
  const ultimas = pantalla.tarjetas();
  expect(ultimas.at(-1)?.url).toBe('url-80');
  expect(ultimas.map(({ url }) => url)).not.toContain('url-1');
  await pantalla.deslizar(0);
  expect(pantalla.tarjetas()[1].etiqueta).toBe('Foto 2 de 80 de Rosalía. Elegida, número 1');
});

it('una que tarda no traba a las demás: entra cuando carga, después de las que ya estaban', async () => {
  const pantalla = await abrir();
  await pantalla.cargar('url-2', VERTICAL);
  await pantalla.cargar('url-3', VERTICAL);
  expect(pantalla.tarjetas()).toEqual([]);
  await act(async () => jest.advanceTimersByTime(3000));
  const antes = lugares(pantalla);
  expect(antes.map(({ url }) => url)).toEqual(['url-2', 'url-3']);
  expect(pantalla.cargando()).toContain('url-1'); // sigue bajando
  await pantalla.cargar('url-1', HORIZONTAL);
  expect(lugares(pantalla).map(({ url }) => url)).toEqual(['url-2', 'url-3', 'url-1']);
  expect(lugares(pantalla).slice(0, 2)).toEqual(antes);
});

it('entra justo en cada iPhone, y si cambia el ancho se acomoda sin perder la selección', async () => {
  const pantalla = await abrir();
  await cargarTodas(pantalla);
  await pantalla.tocar('url-3');
  for (const width of [375, 390, 430, 480, 1024]) {
    mockVentana = { ...mockVentana, width };
    await pantalla.dibujar();
    const derecha = Math.max(...lugares(pantalla).map(({ lugar }) => lugar.left + lugar.width));
    const libre = Math.min(width, 480) - 40;
    expect(libre - derecha).toBeGreaterThanOrEqual(0);
    expect(libre - derecha).toBeLessThanOrEqual(1);
    expect(pantalla.tarjetas()[2].etiqueta).toContain('Elegida, número 1');
  }
});
