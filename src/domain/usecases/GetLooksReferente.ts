import { esIdDeWikidata } from '../entities/Referente';
import type { LooksDeReferente, ReferenteCatalogRepository } from '../repositories/ReferenteCatalogRepository';

export class GetLooksReferente {
  constructor(private readonly repository: ReferenteCatalogRepository) {}

  /**
   * Los looks de un referente del buscador, sin los que ocultó la cuenta con sesión. Los cargados a mano tienen los suyos
   * en el proyecto (ver referenteImages).
   */
  async execute(id: string): Promise<LooksDeReferente> {
    if (!esIdDeWikidata(id)) return { looks: [], ficha: null };
    // Primero los ocultos, que es una lectura rápida: getLooks entrega la ficha rehecha una sola vez, y si después
    // fallara esto se perdería.
    const ocultos = await this.repository.getLooksOcultos(id);
    const { looks, ficha } = await this.repository.getLooks(id);
    return { looks: looks.filter(({ url }) => !ocultos.has(url)), ficha };
  }
}
