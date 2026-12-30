import type { CandidatasDeReferente, VersionReferente } from '../../domain/entities/VersionReferente';
import { ReferentesError } from '../../domain/repositories/ReferenteCatalogRepository';
import type { VersionesReferenteRepository } from '../../domain/repositories/VersionesReferenteRepository';

/** Sin Supabase configurado no hay versiones personales: la ficha no ofrece elegir fotos. */
export class DisabledVersionesReferenteRepository implements VersionesReferenteRepository {
  async getVersiones(): Promise<VersionReferente[] | null> {
    return null;
  }

  async sePuedeElegir(): Promise<boolean> {
    return false;
  }

  async getCandidatas(): Promise<CandidatasDeReferente> {
    throw new ReferentesError('no-disponible');
  }

  async buscarMas(): Promise<CandidatasDeReferente> {
    throw new ReferentesError('no-disponible');
  }

  async armar(): Promise<VersionReferente> {
    throw new ReferentesError('no-disponible');
  }

  async volverALaOriginal(): Promise<void> {
    throw new ReferentesError('no-disponible');
  }
}
