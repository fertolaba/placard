import type { PrendaDeFoto } from '../entities/PrendaDeFoto';

/** Por el id de cada foto (ver fotoDelProyecto e idDeFoto). Una lista vacía = se miró y no se distingue la ropa. */
export type PrendasPorFoto = ReadonlyMap<string, readonly PrendaDeFoto[]>;

/** Qué lleva puesto la persona en cada foto de un referente del buscador. El análisis es el mismo para todas las cuentas. */
export interface PrendasDeFotoRepository {
  /** Las que ya se analizaron de ese referente. No gasta IA. null = falta el SQL (o Supabase). Lanza ReferentesError. */
  getAnalizadas(referenteId: string): Promise<PrendasPorFoto | null>;
  /**
   * Las prendas de una foto; si nadie la analizó antes, la mira la IA en el momento. Lanza ReferentesError: 'no-disponible' =
   * falta el SQL, o la función publicada es anterior; 'limite-diario' = la cuenta ya pidió las fotos nuevas de hoy;
   * 'no-encontrado' = esa foto no es de ese referente.
   */
  mirar(referenteId: string, fotoId: string): Promise<readonly PrendaDeFoto[]>;
}
