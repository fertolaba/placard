import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AccesoriosEnOutfitsRepository } from '../../domain/repositories/AccesoriosEnOutfitsRepository';

const KEY = 'placard.accesoriosEnOutfits';

export class AsyncStorageAccesoriosEnOutfitsRepository implements AccesoriosEnOutfitsRepository {
  async get(): Promise<boolean | null> {
    const value = await AsyncStorage.getItem(KEY);
    return value === 'true' ? true : value === 'false' ? false : null;
  }

  async set(mostrar: boolean): Promise<void> {
    await AsyncStorage.setItem(KEY, String(mostrar));
  }
}
