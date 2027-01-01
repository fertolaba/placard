/** Lo que contesta la función y lo que anota en su registro. */
import type { ModeloEncontrado } from '../../domain/entities/ModeloDeCalzado';
import type { CodigoDeCalzado, RespuestaDeCalzado } from './contract';

export interface RespuestaHttpDeCalzado {
  status: number;
  body: RespuestaDeCalzado;
}

// Nunca un 404: para la app, un 404 quiere decir que la función no está publicada.
const ESTADO_DE_CALZADO: Record<CodigoDeCalzado, number> = {
  no_autorizado: 401,
  pedido_invalido: 400,
  no_encontrada: 422,
  no_se_busca: 422,
  en_curso: 409,
  limite_diario: 429,
  sin_cupo: 429,
  no_disponible: 503,
  error: 500,
};

export const conModelo = (modelo: ModeloEncontrado): RespuestaHttpDeCalzado => ({ status: 200, body: { modelo } });

export const sinModelo = (error: CodigoDeCalzado): RespuestaHttpDeCalzado => ({ status: ESTADO_DE_CALZADO[error], body: { error } });

/**
 * Anota solo un código, nunca el mensaje del error: puede traer la dirección del pedido, con la clave, el link firmado o los ids. Lo que
 * no tiene forma de código tampoco se escribe.
 */
export function anotarFalla(donde: string, error: unknown): void {
  const { code, name } = (error ?? {}) as { code?: unknown; name?: unknown };
  const codigo = [code, name].find((uno) => typeof uno === 'string' && /^\w{1,30}$/.test(uno));
  console.error(`[calzado] ${donde}:`, codigo ?? 'sin código');
}
