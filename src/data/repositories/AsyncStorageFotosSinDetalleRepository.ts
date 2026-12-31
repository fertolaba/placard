import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CurrentUserId } from '../../domain/repositories/AuthRepository';
import type { FotosSinDetalleRepository } from '../../domain/repositories/FotosSinDetalleRepository';

// Una clave por cuenta, terminada en su id: así ninguna ve las de otra y se borran al eliminar la cuenta.
const keyFor = (userId: string) => `placard.fotosSinDetalle.${userId}`;

/** Lo que esté dañado se descarta sin perder el resto: a lo sumo se vuelve a mirar una foto. */
function parseFotos(raw: string | null): Map<string, string> {
  try {
    const fotos: unknown = JSON.parse(raw ?? '{}');
    if (typeof fotos !== 'object' || fotos === null || Array.isArray(fotos)) return new Map();
    return new Map(Object.entries(fotos).filter((entrada): entrada is [string, string] => typeof entrada[1] === 'string'));
  } catch {
    return new Map();
  }
}

export class AsyncStorageFotosSinDetalleRepository implements FotosSinDetalleRepository {
  constructor(private readonly currentUserId: CurrentUserId) {}

  async getAll(): Promise<ReadonlyMap<string, string>> {
    return parseFotos(await AsyncStorage.getItem(keyFor(await this.currentUserId())));
  }

  async agregar(garmentId: string, photoRef: string): Promise<void> {
    const key = keyFor(await this.currentUserId()); // una sola vez: si la sesión cambia, sigue siendo la de quien lo pidió
    const fotos = parseFotos(await AsyncStorage.getItem(key)).set(garmentId, photoRef);
    await AsyncStorage.setItem(key, JSON.stringify(Object.fromEntries(fotos)));
  }
}
