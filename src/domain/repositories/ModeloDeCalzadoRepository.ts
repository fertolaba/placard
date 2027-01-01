import type { ModeloEncontrado, RespuestaAlModelo } from '../entities/ModeloDeCalzado';

/**
 * - 'no-disponible': falta el SQL o la función, o no hay cuentas configuradas.
 * - 'limite': la cuenta ya hizo las búsquedas de hoy, o quedan pocas para todos.
 * - 'error': falló, tardó demasiado o no hay internet. Se puede volver a pedir a mano.
 */
export type MotivoSinModelo = 'no-disponible' | 'limite' | 'error';

export class ModeloError extends Error {
  constructor(readonly motivo: MotivoSinModelo) {
    super(`No se pudo reconocer el calzado: ${motivo}.`);
    Object.setPrototypeOf(this, ModeloError.prototype);
    this.name = 'ModeloError';
  }
}

/** El modelo de cada calzado de la cuenta con sesión. Todo lo que falla sale como ModeloError. */
export interface ModeloDeCalzadoRepository {
  /** Lo que ya se encontró, sin gastar una búsqueda. null = todavía no se buscó, o la búsqueda falló. */
  get(garmentId: string): Promise<ModeloEncontrado | null>;
  /** Busca la foto guardada de esa prenda. Puede tardar 20 segundos. Si ya se había buscado, devuelve lo de esa vez. */
  buscar(garmentId: string): Promise<ModeloEncontrado>;
  responder(garmentId: string, respuesta: RespuestaAlModelo): Promise<void>;
}
