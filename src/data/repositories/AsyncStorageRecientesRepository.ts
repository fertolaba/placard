import AsyncStorage from '@react-native-async-storage/async-storage';
import { MAX_RECIENTES, type ReferenteReciente } from '../../domain/entities/ReferenteReciente';
import type { CurrentUserId } from '../../domain/repositories/AuthRepository';
import type { RecientesRepository } from '../../domain/repositories/RecientesRepository';

// Una clave por cuenta, terminada en su id: así ninguna ve los de otra y se borran al eliminar la cuenta.
const keyFor = (userId: string) => `placard.referentesRecientes.${userId}`;

function aReciente(valor: unknown): ReferenteReciente[] {
  const { id, nombre, ocupacion, fotoUrl } = (valor ?? {}) as Record<string, unknown>;
  if (typeof id !== 'string' || id === '' || typeof nombre !== 'string' || nombre === '') return [];
  return [
    {
      id,
      nombre,
      ocupacion: typeof ocupacion === 'string' ? ocupacion : '',
      fotoUrl: typeof fotoUrl === 'string' ? fotoUrl : null,
    },
  ];
}

/** Lo que esté dañado se descarta sin perder el resto. */
function parseRecientes(raw: string | null): ReferenteReciente[] {
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const porId = new Map<string, ReferenteReciente>();
    for (const reciente of parsed.flatMap(aReciente)) {
      if (!porId.has(reciente.id)) porId.set(reciente.id, reciente);
    }
    return [...porId.values()].slice(0, MAX_RECIENTES);
  } catch {
    return [];
  }
}

/** Los últimos referentes abiertos desde el buscador, en el teléfono. */
export class AsyncStorageRecientesRepository implements RecientesRepository {
  constructor(private readonly currentUserId: CurrentUserId) {}

  async getAll(): Promise<ReferenteReciente[]> {
    return parseRecientes(await AsyncStorage.getItem(keyFor(await this.currentUserId())));
  }

  async actualizar(cambio: (lista: readonly ReferenteReciente[]) => ReferenteReciente[]): Promise<ReferenteReciente[]> {
    const key = keyFor(await this.currentUserId()); // una sola vez: si la sesión cambia, sigue siendo la de quien lo pidió
    const lista = cambio(parseRecientes(await AsyncStorage.getItem(key)));
    await AsyncStorage.setItem(key, JSON.stringify(lista));
    return lista;
  }

  async borrar(): Promise<void> {
    await AsyncStorage.removeItem(keyFor(await this.currentUserId()));
  }
}
