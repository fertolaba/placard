import type { ResultadoReferente } from '../entities/Referente';
import type { ReferenteCatalogRepository } from '../repositories/ReferenteCatalogRepository';

/** Con menos letras no se busca: daría cualquier cosa. */
export const MIN_LETRAS_BUSQUEDA = 3;

export class BuscarReferentes {
  constructor(private readonly repository: ReferenteCatalogRepository) {}

  /** Lanza ReferentesError si no se pudo buscar. */
  async execute(texto: string): Promise<ResultadoReferente[]> {
    const limpio = texto.trim().replace(/\s+/g, ' ');
    return limpio.length < MIN_LETRAS_BUSQUEDA ? [] : this.repository.buscar(limpio);
  }
}
