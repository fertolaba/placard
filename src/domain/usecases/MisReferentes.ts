import type { Referente } from '../entities/Referente';
import type { ReferenteCatalogRepository } from '../repositories/ReferenteCatalogRepository';

/** Los referentes del buscador que sumó la cuenta con sesión. */
export class GetMisReferentes {
  constructor(private readonly repository: ReferenteCatalogRepository) {}

  execute(): Promise<Referente[]> {
    return this.repository.getMisReferentes();
  }
}

export class AgregarReferente {
  constructor(private readonly repository: ReferenteCatalogRepository) {}

  /** Devuelve cómo quedó la lista. */
  execute(id: string): Promise<Referente[]> {
    return this.repository.agregar(id);
  }
}

export class QuitarReferente {
  constructor(private readonly repository: ReferenteCatalogRepository) {}

  /** Devuelve cómo quedó la lista. */
  execute(id: string): Promise<Referente[]> {
    return this.repository.quitar(id);
  }
}
