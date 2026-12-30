import type { BusquedaDeReferentes, ReferenteCatalogRepository } from '../repositories/ReferenteCatalogRepository';

/** Con menos letras no se busca: daría cualquier cosa. */
export const MIN_LETRAS_BUSQUEDA = 3;

export class BuscarReferentes {
  constructor(private readonly repository: ReferenteCatalogRepository) {}

  /** Lanza ReferentesError si no se pudo buscar. */
  async execute(texto: string, signal?: AbortSignal): Promise<BusquedaDeReferentes> {
    const limpio = texto.trim().replace(/\s+/g, ' ');
    return limpio.length < MIN_LETRAS_BUSQUEDA ? { resultados: [], exactos: [], parecidas: false } : this.repository.buscar(limpio, signal);
  }
}
