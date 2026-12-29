import { esIdDeWikidata, type Referente } from '../entities/Referente';
import { ReferentesError, type ReferenteCatalogRepository } from '../repositories/ReferenteCatalogRepository';

export class GetFichaReferente {
  constructor(private readonly repository: ReferenteCatalogRepository) {}

  /** La ficha de un referente del buscador. Lanza ReferentesError. */
  async execute(id: string): Promise<Referente> {
    if (!esIdDeWikidata(id)) throw new ReferentesError('no-encontrado');
    return this.repository.getFicha(id);
  }
}
