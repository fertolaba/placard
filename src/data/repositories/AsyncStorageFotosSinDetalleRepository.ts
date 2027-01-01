import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CurrentUserId } from '../../domain/repositories/AuthRepository';
import type { FotosSinDetalleRepository } from '../../domain/repositories/FotosSinDetalleRepository';

/** Qué se anota de cada prenda: que no se distinguió la tela o el subtipo, o la zona de algún color, o que su calzado ya está acomodado. */
export type ListaDeFotos = 'fotosSinDetalle' | 'fotosSinZona' | 'calzadoAcomodado';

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
  constructor(
    private readonly currentUserId: CurrentUserId,
    private readonly lista: ListaDeFotos = 'fotosSinDetalle',
  ) {}

  /** Una clave por cuenta, terminada en su id: así ninguna ve las de otra y se borran al eliminar la cuenta. */
  private async key(): Promise<string> {
    return `placard.${this.lista}.${await this.currentUserId()}`;
  }

  async getAll(): Promise<ReadonlyMap<string, string>> {
    return parseFotos(await AsyncStorage.getItem(await this.key()));
  }

  async agregar(garmentId: string, mirado: string): Promise<void> {
    const key = await this.key(); // una sola vez: si la sesión cambia, sigue siendo la de quien lo pidió
    const fotos = parseFotos(await AsyncStorage.getItem(key)).set(garmentId, mirado);
    await AsyncStorage.setItem(key, JSON.stringify(Object.fromEntries(fotos)));
  }
}
