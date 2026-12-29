import type { LookReferente } from '../entities/Referente';
import type { ReferenteCatalogRepository } from '../repositories/ReferenteCatalogRepository';

/** "No es esta persona / No me gusta": la foto deja de mostrarse solo para la cuenta con sesión. */
export class OcultarLook {
  constructor(private readonly repository: ReferenteCatalogRepository) {}

  execute(referenteId: string, look: LookReferente): Promise<void> {
    return this.repository.ocultarLook(referenteId, look.url);
  }
}
