import { act } from 'react';
import { AccessibilityInfo, AppState, StyleSheet, type AppStateStatus } from 'react-native';
import { createRoot, type TestInstance } from 'test-renderer';
import { avisarEnTodaLaApp, cambiarAviso, taparAvisos } from '../state/avisosDeTodaLaApp';
import { AvisosDeTodaLaApp } from './AvisosDeTodaLaApp';

let mockCuenta: string | null = 'ana';
let mockVentana = { width: 375, height: 667, scale: 2, fontScale: 1 };
jest.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ user: mockCuenta && { id: mockCuenta } }) }));
jest.mock('../outfits/outfitsTheme', () => ({ useOutfitsTheme: () => ({ scheme: 'light', reducedMotion: true }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 20, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-native-reanimated', () => ({ __esModule: true, default: { View: 'Aviso' } }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockVentana }));

const RODEO = 'La reconocimos: Nike SB Dunk Low Rodeo Edition 1';
const anunciar = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);
const conLector = jest.mocked(AccessibilityInfo.isScreenReaderEnabled);
const DESHACER = { label: 'Deshacer', accessibilityLabel: 'Deshacer: volver al nombre de antes', onPress: () => undefined };

let cambioDeEstado: () => void = () => undefined;
let cerrar: () => Promise<void> = async () => undefined;

/** La raíz de la app y, encima, el modal de cargar una prenda. */
async function abrir() {
  const root = createRoot();
  cerrar = () => act(async () => root.unmount());
  const dibujar = (modal: boolean) =>
    act(async () =>
      root.render(
        <>
          <AvisosDeTodaLaApp />
          {modal ? <AvisosDeTodaLaApp enModal /> : null}
        </>,
      ),
    );
  const avisos = () => root.container.queryAll(({ type }) => type === 'Aviso');
  const texto = (una: TestInstance): string => una.queryAll(({ type }) => type === 'Text').map(({ children }) => children.join(''))[0];
  await dibujar(false);
  return { dibujar, avisos, seLee: () => avisos().map(texto), desde: () => StyleSheet.flatten(avisos()[0].props.style).top };
}
const pasar = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
async function avisar(texto: string, conAccion = false): Promise<number> {
  let id = 0;
  await act(async () => void (id = avisarEnTodaLaApp({ texto, accion: conAccion ? DESHACER : undefined })));
  return id;
}
const anunciados = () => anunciar.mock.calls.map(([texto]) => texto);

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'queueMicrotask', 'nextTick'] });
  anunciar.mockClear();
  conLector.mockResolvedValue(false);
  AppState.currentState = 'active';
  jest.mocked(AppState.addEventListener).mockImplementation((_tipo, listener) => {
    cambioDeEstado = listener as () => void;
    return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
  });
  mockCuenta = 'ana';
  mockVentana = { width: 375, height: 667, scale: 2, fontScale: 1 };
});
afterEach(async () => {
  await cerrar();
  jest.useRealTimers();
});

it('tres seguidos salen de a uno y en orden, 8 segundos cada uno', async () => {
  const { seLee } = await abrir();
  for (const nombre of ['uno', 'dos', 'tres']) await avisar(nombre, true);
  for (const nombre of ['uno', 'dos', 'tres']) {
    expect(seLee()).toEqual([nombre]);
    await pasar(7900);
    expect(seLee()).toEqual([nombre]);
    await pasar(100);
  }
  expect(seLee()).toEqual([]);
  expect(anunciados()).toEqual(['uno', 'dos', 'tres'].map((nombre) => `${nombre}. Podés tocar Deshacer.`));
});

it('con el modal abierto se ve solo ahí; al cerrarlo sigue en la raíz, sin anunciarse otra vez ni empezar de nuevo', async () => {
  const { dibujar, seLee, desde } = await abrir();
  await dibujar(true);
  await avisar('uno', true);
  expect(seLee()).toEqual(['uno']);
  expect(desde()).toBe(64); // en iPhone el modal ya arranca debajo de la barra de estado
  await pasar(5000);
  await dibujar(false);
  expect(seLee()).toEqual(['uno']);
  expect(desde()).toBe(84);
  await pasar(3000);
  expect(seLee()).toEqual([]);
  expect(anunciados()).toHaveLength(1);
});

it('mientras lo taparía la cámara o una hoja espera, y después dura lo mismo', async () => {
  const { seLee } = await abrir();
  const destapar = [taparAvisos(), taparAvisos()];
  await avisar('uno', true);
  await pasar(20_000);
  expect([seLee(), anunciados()]).toEqual([[], []]);
  await act(async () => (destapar[0](), destapar[0]())); // destapar dos veces la misma no cuenta doble
  expect(seLee()).toEqual([]);
  await act(async () => destapar[1]());
  await pasar(7900);
  expect(seLee()).toEqual(['uno']);
});

it('con la app atrás espera a que vuelva', async () => {
  const { seLee } = await abrir();
  const pasarA = (estado: AppStateStatus) =>
    act(async () => {
      AppState.currentState = estado;
      cambioDeEstado();
    });
  await pasarA('background');
  await avisar('uno', true);
  await pasar(60_000);
  expect(seLee()).toEqual([]);
  await pasarA('active');
  expect(seLee()).toEqual(['uno']);
});

it('con VoiceOver activo dura más', async () => {
  conLector.mockResolvedValue(true);
  const { seLee } = await abrir();
  await avisar('uno', true);
  await pasar(20_000);
  expect(seLee()).toEqual(['uno']);
  await pasar(4000);
  expect(seLee()).toEqual([]);
});

it('el que cambia de texto conserva el lugar; el fijo no se va solo', async () => {
  const { seLee } = await abrir();
  const id = await avisar('uno', true);
  await avisar('dos');
  await act(async () => cambiarAviso(id, { texto: 'Deshaciendo…', fijo: true }));
  await pasar(60_000);
  expect(seLee()).toEqual(['Deshaciendo…']);
  await act(async () => cambiarAviso(id, { texto: 'Listo' }));
  await pasar(4000);
  expect(seLee()).toEqual(['dos']);
  await pasar(4000);
  await act(async () => cambiarAviso(id, { texto: 'tarde' }));
  expect(seLee()).toEqual([]);
});

it('los de una cuenta no se ven en otra', async () => {
  const { dibujar, seLee } = await abrir();
  await avisar('uno', true);
  await avisar('dos', true);
  mockCuenta = 'beto';
  await dibujar(false);
  await pasar(60_000);
  expect(seLee()).toEqual([]);
});

it('el nombre se lee entero, y con letra grande el botón pasa abajo', async () => {
  const { dibujar, avisos } = await abrir();
  await avisar(RODEO, true);
  const mirar = () => {
    const [aviso] = avisos();
    const textos = aviso.queryAll(({ type }) => type === 'Text');
    return { direccion: StyleSheet.flatten(aviso.props.style).flexDirection, renglones: textos.map(({ props }) => props.numberOfLines ?? null) };
  };
  expect(mirar()).toMatchObject({ direccion: 'row', renglones: [null, null] });
  mockVentana = { ...mockVentana, fontScale: 2 };
  await dibujar(true); // al pasar al modal se vuelve a dibujar
  expect(mirar().direccion).toBe('column');
});
