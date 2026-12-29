import type { FotoPropia } from '../entities/Referente';
import type { FotosPropiasRepository } from '../repositories/FotosPropiasRepository';

export class GetFotosPropias {
  constructor(private readonly repository: FotosPropiasRepository) {}

  /** null = no disponible: la ficha no ofrece sumar fotos. */
  execute(referenteId: string): Promise<FotoPropia[] | null> {
    return this.repository.getDe(referenteId);
  }
}

export class AgregarFotoPropia {
  constructor(private readonly repository: FotosPropiasRepository) {}

  execute(referenteId: string, sourceUri: string): Promise<FotoPropia> {
    return this.repository.agregar(referenteId, sourceUri);
  }
}

export class QuitarFotoPropia {
  constructor(private readonly repository: FotosPropiasRepository) {}

  execute(foto: FotoPropia): Promise<void> {
    return this.repository.quitar(foto);
  }
}
