import AsyncStorage from '@react-native-async-storage/async-storage';
import { AsyncStorageReferenteRepository } from './AsyncStorageReferenteRepository';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeEach(() => AsyncStorage.clear());

describe('referentes guardados', () => {
  it('conserva los del seed y los del buscador; un id que ya no existe se ignora', async () => {
    const repository = new AsyncStorageReferenteRepository(async () => 'ana');
    await repository.setGuardados(['bad-bunny', 'Q615', 'uno-que-se-borro', 'Q0']);
    await expect(repository.getGuardados()).resolves.toEqual(['bad-bunny', 'Q615']);
  });

  it('cada cuenta tiene los suyos', async () => {
    await new AsyncStorageReferenteRepository(async () => 'ana').setGuardados(['Q615']);
    await expect(new AsyncStorageReferenteRepository(async () => 'beto').getGuardados()).resolves.toEqual([]);
  });
});
