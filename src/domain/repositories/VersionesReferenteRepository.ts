import type { CandidatasDeReferente, VersionReferente } from '../entities/VersionReferente';

/** Las versiones personales de los referentes del buscador: las fotos que eligió cada cuenta y la ficha que salió de ellas. */
export interface VersionesReferenteRepository {
  /** Todas las de la cuenta con sesión. null = falta el SQL (o Supabase): no se ofrece elegir. Lanza ReferentesError. */
  getVersiones(): Promise<VersionReferente[] | null>;
  /** Si la función publicada sabe armar versiones y tiene con qué. Nunca falla: si no se pudo saber, false. */
  sePuedeElegir(): Promise<boolean>;
  /** Las fotos para elegir. No gasta búsquedas, salvo que las guardadas hayan vencido. Lanza ReferentesError. */
  getCandidatas(id: string): Promise<CandidatasDeReferente>;
  /** Pide la página siguiente del buscador y devuelve todas las fotos, las nuevas al final. Lanza ReferentesError. */
  buscarMas(id: string): Promise<CandidatasDeReferente>;
  /**
   * Arma la versión con esas fotos (`FotoCandidata.id`, en el orden elegido) y la guarda: puede tardar hasta un minuto.
   * Reemplaza la que hubiera. Lanza ReferentesError: 'no-encontrado' = alguna de esas fotos ya no está entre las candidatas;
   * 'sin-informacion' = en esas fotos no se ve ropa suficiente.
   */
  armar(id: string, fotos: readonly string[]): Promise<VersionReferente>;
  /** Borra la versión personal. Si no había, no pasa nada. Lanza ReferentesError. */
  volverALaOriginal(id: string): Promise<void>;
}
