import type { Garment } from '../../domain/entities/Garment';
import type { FondoDeFoto } from '../../domain/services/FondoDeFoto';
import { fondoDeFoto, pausarFondos, pedirFondo } from './fondosDeFotos';

const mockVistas: string[] = [];
jest.mock('../../core/di/container', () => ({
  container: {
    detectorDeFondo: {
      recordado: async ({ photoRef }: { photoRef: string }): Promise<FondoDeFoto | null> =>
        photoRef.startsWith('de-ayer') ? { tipo: 'transparente' } : photoRef.startsWith('sin-medir') ? { tipo: 'claro', luz: 1 } : null,
      detectar: async ({ photoRef }: { photoRef: string }): Promise<FondoDeFoto | null> => {
        mockVistas.push(photoRef);
        if (photoRef.startsWith('rota')) throw new Error('no se lee');
        if (photoRef === 'sin-medir-rota.jpg') return null;
        return photoRef.startsWith('sin-medir') ? { tipo: 'claro', luz: 1, prenda: null } : { tipo: 'otro' };
      },
    },
  },
}));

const prenda = (photoRef: string | null) => ({ id: photoRef ?? 'x', photoRef, imageUri: photoRef }) as Garment;

beforeEach(() => {
  jest.useFakeTimers();
  mockVistas.splice(0);
});
afterEach(() => jest.useRealTimers());
const pasan = (ms: number) => jest.advanceTimersByTimeAsync(ms);

it('avisa cuando se sabe, y no vuelve a mirar la misma', async () => {
  const [una, otra] = [jest.fn(), jest.fn()];
  pedirFondo(prenda('a.jpg'), una);
  pedirFondo(prenda('a.jpg'), otra);
  expect(fondoDeFoto(prenda('a.jpg'))).toBeNull();
  await pasan(1000);
  expect([una, otra].map((listener) => listener.mock.calls.length)).toEqual([1, 1]);
  expect(fondoDeFoto(prenda('a.jpg'))).toEqual({ tipo: 'otro' });
  pedirFondo(prenda('a.jpg'), una);
  await pasan(1000);
  expect(mockVistas).toEqual(['a.jpg']);
});

it('la que ya se miró otro día sale enseguida, sin abrirla', async () => {
  const listener = jest.fn();
  pedirFondo(prenda('de-ayer.jpg'), listener);
  await pasan(0);
  expect(listener).toHaveBeenCalledTimes(1);
  expect(fondoDeFoto(prenda('de-ayer.jpg'))).toEqual({ tipo: 'transparente' });
  await pasan(1000);
  expect(mockVistas).toEqual([]);
});

it('mientras aparecen fotos no mira ninguna; después, la última primero y sin las que salieron de la pantalla', async () => {
  const bajas: (() => void)[] = [];
  for (const foto of ['1.jpg', '2.jpg', '3.jpg', '4.jpg']) {
    bajas.push(pedirFondo(prenda(foto), jest.fn()));
    await pasan(150);
  }
  expect(mockVistas).toEqual([]);
  bajas[1]();
  await pasan(2000);
  expect(mockVistas).toEqual(['4.jpg', '3.jpg', '1.jpg']);
});

it('una que no se puede leer no traba a las demás ni se reintenta', async () => {
  pedirFondo(prenda('5.jpg'), jest.fn());
  pedirFondo(prenda('rota.jpg'), jest.fn());
  await pasan(1000);
  expect(mockVistas).toEqual(['rota.jpg', '5.jpg']);
  expect(fondoDeFoto(prenda('rota.jpg'))).toBeNull();
  pedirFondo(prenda('rota.jpg'), jest.fn());
  pedirFondo(prenda(null), jest.fn());
  await pasan(1000);
  expect(mockVistas).toHaveLength(2);
});

it('la de antes de medir la prenda se ve enseguida y se mira de nuevo una vez, aunque no se pueda', async () => {
  for (const [ref, despues] of [
    ['sin-medir.jpg', { tipo: 'claro', luz: 1, prenda: null }],
    ['sin-medir-rota.jpg', { tipo: 'claro', luz: 1 }],
  ] as const) {
    const baja = pedirFondo(prenda(ref), jest.fn());
    await pasan(0);
    expect(fondoDeFoto(prenda(ref))).toEqual({ tipo: 'claro', luz: 1 });
    await pasan(1000);
    expect(fondoDeFoto(prenda(ref))).toEqual(despues);
    baja();
    pedirFondo(prenda(ref), jest.fn());
    await pasan(1000);
    expect(mockVistas.filter((una) => una === ref)).toHaveLength(1);
  }
});

it('en pausa no mira ninguna, y después sigue', async () => {
  pausarFondos(true);
  pedirFondo(prenda('6.jpg'), jest.fn());
  await pasan(2000);
  expect(mockVistas).toEqual([]);
  pausarFondos(false);
  await pasan(1000);
  expect(mockVistas).toEqual(['6.jpg']);
});
