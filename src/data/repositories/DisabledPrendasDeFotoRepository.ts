import type { PrendaDeFoto } from '../../domain/entities/PrendaDeFoto';
import type { PrendasDeFotoRepository, PrendasPorFoto } from '../../domain/repositories/PrendasDeFotoRepository';
import { ReferentesError } from '../../domain/repositories/ReferenteCatalogRepository';

/** Sin Supabase configurado no se analizan las fotos de la web: se abren como siempre. */
export class DisabledPrendasDeFotoRepository implements PrendasDeFotoRepository {
  async getAnalizadas(): Promise<PrendasPorFoto | null> {
    return null;
  }

  async mirar(): Promise<readonly PrendaDeFoto[]> {
    throw new ReferentesError('no-disponible');
  }
}
