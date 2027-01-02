import AsyncStorage from '@react-native-async-storage/async-storage';
import type { GestoDelMazoRepository } from '../../domain/repositories/GestoDelMazoRepository';

const KEY = 'placard.gestoDelMazo';

export class AsyncStorageGestoDelMazoRepository implements GestoDelMazoRepository {
  async yaSeVio(): Promise<boolean> {
    return (await AsyncStorage.getItem(KEY)) !== null;
  }

  async anotar(): Promise<void> {
    await AsyncStorage.setItem(KEY, 'visto');
  }
}
