import type { FotoPropia } from '../../domain/entities/Referente';
import type { FotosPropiasRepository } from '../../domain/repositories/FotosPropiasRepository';
import { ReferentesError } from '../../domain/repositories/ReferenteCatalogRepository';

/** Sin Supabase configurado no se pueden sumar fotos: la ficha no ofrece hacerlo. */
export class DisabledFotosPropiasRepository implements FotosPropiasRepository {
  async getDe(): Promise<FotoPropia[] | null> {
    return null;
  }

  async agregar(): Promise<FotoPropia> {
    throw new ReferentesError('no-disponible');
  }

  async quitar(): Promise<void> {
    throw new ReferentesError('no-disponible');
  }
}
