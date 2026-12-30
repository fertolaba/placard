import { esIdDeWikidata } from '../entities/Referente';
import type { CandidatasDeReferente, VersionReferente } from '../entities/VersionReferente';
import { ReferentesError, type ReferenteCatalogRepository } from '../repositories/ReferenteCatalogRepository';
import type { VersionesReferenteRepository } from '../repositories/VersionesReferenteRepository';
import { esSeleccionValida } from '../services/versionReferente';

export class GetVersionesReferente {
  constructor(private readonly repository: VersionesReferenteRepository) {}

  /** Todas las versiones personales de la cuenta con sesión. null = falta el SQL: no se ofrece elegir fotos. */
  execute(): Promise<VersionReferente[] | null> {
    return this.repository.getVersiones();
  }
}

export class SePuedenElegirFotos {
  constructor(private readonly repository: VersionesReferenteRepository) {}

  /** Si la función publicada sabe armar versiones. Nunca falla. */
  execute(): Promise<boolean> {
    return this.repository.sePuedeElegir();
  }
}

export class GetCandidatasReferente {
  constructor(
    private readonly repository: VersionesReferenteRepository,
    private readonly catalogo: ReferenteCatalogRepository,
  ) {}

  /** Las fotos para elegir, sin las que ocultó la cuenta: ya se le dijo que no aparecen más. */
  async execute(id: string): Promise<CandidatasDeReferente> {
    return this.sinOcultas(id, () => this.repository.getCandidatas(id));
  }

  /** Lo mismo, con las de la página siguiente del buscador al final. */
  async buscarMas(id: string): Promise<CandidatasDeReferente> {
    return this.sinOcultas(id, () => this.repository.buscarMas(id));
  }

  private async sinOcultas(id: string, pedir: () => Promise<CandidatasDeReferente>): Promise<CandidatasDeReferente> {
    if (!esIdDeWikidata(id)) throw new ReferentesError('no-encontrado');
    // Primero las ocultas, que es una lectura rápida: si falla, no se llegó a pedir nada a la función.
    const ocultas = await this.catalogo.getLooksOcultos(id);
    const { fotos, puedeBuscarMas } = await pedir();
    return { fotos: fotos.filter(({ url }) => !ocultas.has(url)), puedeBuscarMas };
  }
}

export class ArmarVersionReferente {
  constructor(private readonly repository: VersionesReferenteRepository) {}

  /** Con menos de 3 fotos, más de 6 o repetidas no se manda nada. Lanza ReferentesError. */
  async execute(id: string, fotos: readonly string[]): Promise<VersionReferente> {
    if (!esIdDeWikidata(id)) throw new ReferentesError('no-encontrado');
    if (!esSeleccionValida(fotos)) throw new ReferentesError('error', 'La cantidad de fotos no es válida.');
    return this.repository.armar(id, fotos);
  }
}

export class VolverALaOriginal {
  constructor(private readonly repository: VersionesReferenteRepository) {}

  execute(id: string): Promise<void> {
    return this.repository.volverALaOriginal(id);
  }
}
