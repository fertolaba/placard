import type { Referente } from '../../domain/entities/Referente';
import {
  ReferentesError,
  type BusquedaDeReferentes,
  type LooksDeReferente,
  type ReferenteCatalogRepository,
} from '../../domain/repositories/ReferenteCatalogRepository';

/** Sin Supabase configurado no hay buscador: Inspiración muestra solo los referentes cargados a mano. */
export class DisabledReferenteCatalogRepository implements ReferenteCatalogRepository {
  async buscar(): Promise<BusquedaDeReferentes> {
    throw new ReferentesError('no-disponible');
  }

  async getFicha(): Promise<Referente> {
    throw new ReferentesError('no-disponible');
  }

  async getLooks(): Promise<LooksDeReferente> {
    return { looks: [], ficha: null, proximoIntento: new Date() }; // que no se puedan buscar no es que no haya
  }

  async getLooksOcultos(): Promise<ReadonlySet<string>> {
    return new Set();
  }

  async ocultarLook(): Promise<void> {
    throw new ReferentesError('no-disponible');
  }

  async getMisReferentes(): Promise<Referente[]> {
    return [];
  }

  async agregar(): Promise<Referente[]> {
    throw new ReferentesError('no-disponible');
  }

  async quitar(): Promise<Referente[]> {
    throw new ReferentesError('no-disponible');
  }
}
