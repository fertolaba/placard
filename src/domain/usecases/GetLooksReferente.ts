import { esIdDeWikidata } from '../entities/Referente';
import type { LooksDeReferente, ReferenteCatalogRepository } from '../repositories/ReferenteCatalogRepository';

export interface LooksParaLaCuenta extends LooksDeReferente {
  /** Las direcciones que ocultó la cuenta: ya no están en `looks`, pero pueden estar en su versión personal. */
  ocultos: ReadonlySet<string>;
}

export class GetLooksReferente {
  constructor(private readonly repository: ReferenteCatalogRepository) {}

  /**
   * Los looks de un referente del buscador, sin los que ocultó la cuenta con sesión. Los cargados a mano tienen los suyos
   * en el proyecto (ver referenteImages).
   */
  async execute(id: string): Promise<LooksParaLaCuenta> {
    if (!esIdDeWikidata(id)) return { looks: [], ficha: null, proximoIntento: null, ocultos: new Set() };
    // Primero los ocultos, que es una lectura rápida: getLooks entrega la ficha rehecha una sola vez, y si después
    // fallara esto se perdería.
    const ocultos = await this.repository.getLooksOcultos(id);
    const { looks, ficha, proximoIntento } = await this.repository.getLooks(id);
    const visibles = looks.filter(({ url }) => !ocultos.has(url));
    // Si no queda ninguno porque los ocultó todos, no falló nada.
    const losOcultoTodos = looks.length > 0 && visibles.length === 0;
    return { looks: visibles, ficha, proximoIntento: losOcultoTodos ? null : proximoIntento, ocultos };
  }
}
