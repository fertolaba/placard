import type { LookReferente, Referente, ResultadoReferente } from '../entities/Referente';

/**
 * Por qué no se pudo buscar o armar una ficha:
 * - 'no-disponible': falta publicar la función o crear las tablas (o no hay Supabase configurado).
 * - 'sin-conexion': el teléfono no tiene internet.
 * - 'limite-diario': la persona ya armó todas las fichas nuevas del día.
 * - 'sin-informacion': la IA no conoce bien su estilo.
 * - 'no-encontrado': ese id no es de una persona que el buscador muestre.
 * - 'error': cualquier otra cosa; vale la pena reintentar.
 */
export type MotivoReferentes = 'no-disponible' | 'sin-conexion' | 'limite-diario' | 'sin-informacion' | 'no-encontrado' | 'error';

export class ReferentesError extends Error {
  constructor(
    public readonly motivo: MotivoReferentes,
    message: string = motivo,
  ) {
    super(message);
    Object.setPrototypeOf(this, ReferentesError.prototype);
    this.name = 'ReferentesError';
  }
}

export interface LooksDeReferente {
  /** Los elegidos para todos, en orden: los primeros LOOKS_A_LA_VISTA se muestran y los demás son de reserva. */
  looks: LookReferente[];
  /** La ficha, si cambió desde la última que devolvió getFicha o getMisReferentes: al elegir los looks se rehace. null = es la misma. */
  ficha: Referente | null;
}

/** El catálogo compartido de referentes (los que se encuentran con el buscador), cuáles sumó cada cuenta y qué fotos ocultó. */
export interface ReferenteCatalogRepository {
  /** Personas que coinciden con lo escrito, como mucho 8. Lanza ReferentesError. */
  buscar(texto: string): Promise<ResultadoReferente[]>;
  /** La ficha de una persona por su id de Wikidata; si nadie la pidió antes, se arma en el momento. Lanza ReferentesError. */
  getFicha(id: string): Promise<Referente>;
  /**
   * Los looks de alguien que ya tiene ficha. Si todavía no se buscaron, se buscan en el momento (puede tardar hasta un
   * minuto). Lista vacía = no hay, o falta correr el SQL o publicar la función. Lanza ReferentesError si falló.
   */
  getLooks(id: string): Promise<LooksDeReferente>;
  /** Las direcciones (`url`) de los looks que ocultó la cuenta con sesión en esa ficha. Si falta la tabla, ninguna. */
  getLooksOcultos(id: string): Promise<ReadonlySet<string>>;
  /** Oculta un look solo para la cuenta con sesión. Si ya estaba oculto, no pasa nada. Lanza ReferentesError. */
  ocultarLook(id: string, url: string): Promise<void>;
  /** Los que sumó la cuenta con sesión, del más nuevo al más viejo. Si faltan las tablas, una lista vacía. */
  getMisReferentes(): Promise<Referente[]>;
  /** Suma uno que ya tiene ficha y devuelve cómo quedó la lista. Si ya estaba, no lo repite. */
  agregar(id: string): Promise<Referente[]>;
  /** Lo saca y devuelve cómo quedó la lista. La ficha sigue en el catálogo para los demás. */
  quitar(id: string): Promise<Referente[]>;
}
