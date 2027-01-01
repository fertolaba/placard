import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import { AsyncStorageSavedOutfitRepository } from './AsyncStorageSavedOutfitRepository';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const outfit = (id: string): SavedOutfit => ({ id, garmentIds: [`${id}-remera`, `${id}-jean`], styleId: null });
const de = (cuenta: string) => new AsyncStorageSavedOutfitRepository(async () => cuenta);
const esViejo = ({ id }: SavedOutfit) => id.startsWith('viejo');

beforeEach(async () => {
  await AsyncStorage.clear();
  await de('ana').setAll([outfit('viejo-1'), outfit('a'), outfit('viejo-2')]);
  await de('beto').setAll([outfit('viejo-1'), outfit('b')]);
});

it('saca los que sobran de esa cuenta y de ninguna otra, aunque la sesión sea de otra', async () => {
  await expect(de('beto').quitar('ana', esViejo)).resolves.toBe(true);
  await expect(de('ana').getAll()).resolves.toEqual([outfit('a')]);
  await expect(de('beto').getAll()).resolves.toEqual([outfit('viejo-1'), outfit('b')]);
});

it('si la cuenta cambia entre que lee y escribe, no pasa la lista de una a la otra', async () => {
  let cuenta = 'ana';
  const repository = new AsyncStorageSavedOutfitRepository(async () => cuenta);
  await repository.quitar('ana', (uno) => {
    cuenta = 'beto';
    return esViejo(uno);
  });
  await expect(de('ana').getAll()).resolves.toEqual([outfit('a')]);
  await expect(de('beto').getAll()).resolves.toEqual([outfit('viejo-1'), outfit('b')]);
});

it('sin ninguno para sacar no escribe', async () => {
  const escribir = jest.mocked(AsyncStorage.setItem).mockClear();
  await expect(de('ana').quitar('ana', () => false)).resolves.toBe(false);
  await expect(de('ana').quitar('nadie', () => true)).resolves.toBe(false);
  expect(escribir).not.toHaveBeenCalled();
});
