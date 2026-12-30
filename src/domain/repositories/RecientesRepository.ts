import type { ReferenteReciente } from '../entities/ReferenteReciente';

/** Los últimos artistas que abrió la cuenta con sesión desde el buscador, el más nuevo primero. */
export interface RecientesRepository {
  /** Si nunca se guardaron, o lo guardado está dañado, una lista vacía. Lanza un error si no se pudo leer. */
  getAll(): Promise<ReferenteReciente[]>;
  /**
   * Cambia la lista y devuelve cómo quedó. Lee y escribe siempre en la misma cuenta, aunque la sesión cambie en el medio. Si no
   * se puede leer no escribe: pisaría lo que había.
   */
  actualizar(cambio: (lista: readonly ReferenteReciente[]) => ReferenteReciente[]): Promise<ReferenteReciente[]>;
  /** No lee nada: también sirve si lo guardado no se puede leer. */
  borrar(): Promise<void>;
}
