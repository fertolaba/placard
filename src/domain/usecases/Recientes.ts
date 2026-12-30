import { MAX_RECIENTES, type ReferenteReciente } from '../entities/ReferenteReciente';
import type { RecientesRepository } from '../repositories/RecientesRepository';

/** Primero y sin repetir. Se copia campo por campo: un resultado del buscador trae más datos, y esos no se guardan. */
export function conReciente(lista: readonly ReferenteReciente[], { id, nombre, ocupacion, fotoUrl }: ReferenteReciente): ReferenteReciente[] {
  return [{ id, nombre, ocupacion, fotoUrl }, ...lista.filter((otro) => otro.id !== id)].slice(0, MAX_RECIENTES);
}

export const sinReciente = (lista: readonly ReferenteReciente[], id: string): ReferenteReciente[] => lista.filter((otro) => otro.id !== id);

export class GetRecientes {
  constructor(private readonly repository: RecientesRepository) {}

  execute(): Promise<ReferenteReciente[]> {
    return this.repository.getAll();
  }
}

/** Devuelve cómo quedó la lista, igual que las otras dos. */
export class AgregarReciente {
  constructor(private readonly repository: RecientesRepository) {}

  execute(reciente: ReferenteReciente): Promise<ReferenteReciente[]> {
    return this.repository.actualizar((lista) => conReciente(lista, reciente));
  }
}

export class QuitarReciente {
  constructor(private readonly repository: RecientesRepository) {}

  execute(id: string): Promise<ReferenteReciente[]> {
    return this.repository.actualizar((lista) => sinReciente(lista, id));
  }
}

export class BorrarRecientes {
  constructor(private readonly repository: RecientesRepository) {}

  async execute(): Promise<ReferenteReciente[]> {
    await this.repository.borrar();
    return [];
  }
}
