import type { Artista } from '../entities/Referente';
import type { ReferenteRepository } from '../repositories/ReferenteRepository';

/** La lista de artistas de la app: el buscador los muestra al instante, sin internet y en cualquier cuenta. */
export class GetArtistas {
  constructor(private readonly repository: ReferenteRepository) {}

  execute(): Promise<readonly Artista[]> {
    return this.repository.getArtistas();
  }
}
