import type { FotoPropia } from '../entities/Referente';

/** Las fotos que cada cuenta suma a las fichas de los referentes. Son privadas y por ahora solo se muestran: no van a la IA. */
export interface FotosPropiasRepository {
  /** Las de un referente, de la más nueva a la más vieja. null = no disponible (falta el SQL o Supabase). Lanza ReferentesError. */
  getDe(referenteId: string): Promise<FotoPropia[] | null>;
  /** Sube una foto y devuelve cómo quedó. Lanza ReferentesError; si falla no queda nada a medio subir. */
  agregar(referenteId: string, sourceUri: string): Promise<FotoPropia>;
  /** La borra. No falla si ya no existe. Lanza ReferentesError. */
  quitar(foto: FotoPropia): Promise<void>;
}
