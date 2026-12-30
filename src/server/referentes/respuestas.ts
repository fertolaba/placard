/** Lo que contesta la función y lo que anota en su registro. */
import type { CodigoError, RespuestaReferentes } from './contract';

export interface RespuestaDelManejador {
  status: number;
  body: RespuestaReferentes;
}

// Nunca un 404: para la app, un 404 quiere decir que la función no está publicada.
const ESTADO_HTTP: Record<CodigoError, number> = {
  no_autorizado: 401,
  pedido_invalido: 400,
  no_encontrado: 422,
  sin_informacion: 422,
  limite_diario: 429,
  foto_desconocida: 422,
  no_disponible: 503,
  error: 500,
};

export const fallo = (error: CodigoError, status = ESTADO_HTTP[error]): RespuestaDelManejador => ({ status, body: { error } });

/** Solo el código y el mensaje del error: nunca el token, una clave ni datos de la cuenta. */
export function registrar(donde: string, error: unknown): void {
  const { code, status, message } = (error ?? {}) as { code?: unknown; status?: unknown; message?: unknown };
  const texto = String(message ?? '')
    // Algunos errores de Google citan la clave, y la del buscador de fotos viaja en la dirección del pedido.
    .replace(/api_key(?::|=|%3D)[^\s'"&]+|AIza[\w-]+/gi, '[clave]')
    .slice(0, 200);
  console.error(`[referentes] ${donde}:`, String(code ?? status ?? 'sin código'), texto);
}
