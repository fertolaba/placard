import AsyncStorage from '@react-native-async-storage/async-storage';
import { AsyncStorageAccountLocalData } from '../storage/AsyncStorageAccountLocalData';
import { AsyncStorageFotosSinDetalleRepository } from './AsyncStorageFotosSinDetalleRepository';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const de = (userId: string) => new AsyncStorageFotosSinDetalleRepository(async () => userId);
const guardadas = async (userId: string) => Object.fromEntries(await de(userId).getAll());

beforeEach(() => AsyncStorage.clear());

it('recuerda la última foto mirada de cada prenda, por cuenta', async () => {
  await de('ana').agregar('campera', 'vieja.jpg');
  await de('ana').agregar('jean', 'jean.jpg');
  await de('ana').agregar('campera', 'nueva.jpg');
  await expect(guardadas('ana')).resolves.toEqual({ campera: 'nueva.jpg', jean: 'jean.jpg' });
  await expect(guardadas('beto')).resolves.toEqual({});
});

it('lo dañado se descarta sin perder el resto', async () => {
  for (const [guardado, esperado] of [
    ['{no es json', {}],
    ['null', {}],
    ['["a.jpg"]', {}],
    ['{"campera":5,"jean":"jean.jpg"}', { jean: 'jean.jpg' }],
  ] as const) {
    await AsyncStorage.setItem('placard.fotosSinDetalle.ana', guardado);
    await expect(guardadas('ana')).resolves.toEqual(esperado);
  }
});

it('las fotos sin zona van en otra lista, que también se borra con la cuenta', async () => {
  const sinZona = new AsyncStorageFotosSinDetalleRepository(async () => 'ana', 'fotosSinZona');
  await de('ana').agregar('campera', 'campera.jpg');
  await sinZona.agregar('campera', 'campera.jpg|#C0392B');
  await expect(guardadas('ana')).resolves.toEqual({ campera: 'campera.jpg' });
  await expect(sinZona.getAll()).resolves.toEqual(new Map([['campera', 'campera.jpg|#C0392B']]));
  await new AsyncStorageAccountLocalData(async () => 'ana', async () => undefined).clear();
  await expect(sinZona.getAll()).resolves.toEqual(new Map());
});

it('se borran al eliminar la cuenta; las de otra cuenta quedan', async () => {
  await de('ana').agregar('campera', 'campera.jpg');
  await de('beto').agregar('jean', 'jean.jpg');
  await new AsyncStorageAccountLocalData(async () => 'ana', async () => undefined).clear();
  await expect(guardadas('ana')).resolves.toEqual({});
  await expect(guardadas('beto')).resolves.toEqual({ jean: 'jean.jpg' });
});
