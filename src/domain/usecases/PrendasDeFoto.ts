import { fotoDelProyecto, type PrendaDeFoto } from '../entities/PrendaDeFoto';
import { esIdDeWikidata } from '../entities/Referente';
import type { PrendasDeFotoRepository, PrendasPorFoto } from '../repositories/PrendasDeFotoRepository';
import { ReferentesError } from '../repositories/ReferenteCatalogRepository';
import { esIdDeFoto } from '../services/idDeFoto';

/** Las de las fotos que vienen con la app, por el id del referente: una lista por foto, en el orden en que se muestran. */
export type PrendasDelProyecto = Readonly<Record<string, readonly (readonly PrendaDeFoto[])[]>>;

const NINGUNA: PrendasPorFoto = new Map();

export class GetPrendasAnalizadas {
  private readonly cargadas: ReadonlyMap<string, PrendasPorFoto>;

  constructor(
    private readonly repository: PrendasDeFotoRepository,
    delProyecto: PrendasDelProyecto,
  ) {
    const porFoto = (fotos: PrendasDelProyecto[string]): PrendasPorFoto => new Map(fotos.map((prendas, indice) => [fotoDelProyecto(indice), prendas]));
    this.cargadas = new Map(Object.entries(delProyecto).map(([id, fotos]) => [id, porFoto(fotos)]));
  }

  /** Las de un referente cargado a mano, al instante: están en el proyecto. null = es del buscador, hay que leerlas. */
  delProyecto(referenteId: string): PrendasPorFoto | null {
    return esIdDeWikidata(referenteId) ? null : (this.cargadas.get(referenteId) ?? NINGUNA);
  }

  /** Las que ya se analizaron de ese referente. No gasta IA. null = falta el SQL. Lanza ReferentesError. */
  async execute(referenteId: string): Promise<PrendasPorFoto | null> {
    return this.delProyecto(referenteId) ?? this.repository.getAnalizadas(referenteId);
  }
}

export class MirarPrendasDeFoto {
  constructor(
    private readonly repository: PrendasDeFotoRepository,
    private readonly analizadas: Pick<GetPrendasAnalizadas, 'delProyecto'>,
  ) {}

  /**
   * Las prendas de una foto. En un referente cargado a mano no hay red ni IA; en uno del buscador, la mira la IA solo si nadie la
   * había pedido antes. Lanza ReferentesError.
   */
  async execute(referenteId: string, fotoId: string): Promise<readonly PrendaDeFoto[]> {
    const cargadas = this.analizadas.delProyecto(referenteId);
    const prendas = cargadas?.get(fotoId);
    if (prendas) return prendas;
    // Con otra cosa la función contestaría lo mismo que una anterior, que no conoce el pedido: parecería que falta publicarla.
    if (cargadas || !esIdDeFoto(fotoId)) throw new ReferentesError('no-encontrado');
    return this.repository.mirar(referenteId, fotoId);
  }
}
