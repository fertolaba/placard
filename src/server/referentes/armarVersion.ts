import { askGemini, GeminiApiError } from '../../data/ai/geminiClient';
import type { ResultadoFicha } from '../../domain/entities/FichaEstilo';
import { MAX_FOTOS_VERSION, MIN_FOTOS_VERSION } from '../../domain/entities/VersionReferente';
import { parseFichaEstilo } from '../../domain/services/fichaReferente';
import { confianzaSegunLooks } from '../../domain/services/looksReferente';
import type { ArmarEstiloDeFotos } from './contract';
import type { GenerarEstiloConfig } from './generarEstilo';
import { ESQUEMA_VERSION, partesDeVersion } from './promptVersion';

/** Tope total: de los 48 s que tiene la función hasta que contesta la IA, deja lugar para bajar antes las miniaturas. */
export const TOPE_ARMAR_VERSION_MS = 34_000;
/** Por intento. La respuesta es más corta que la de los looks, pero acá no hay otra ficha a la que recurrir: conviene esperar. */
const INTENTO_ARMAR_VERSION_MS = 18_000;
const LOG_ARMAR_VERSION = '[versión de referente]';

/**
 * Le muestra a Gemini las fotos que eligió una cuenta, en UNA llamada (más los reintentos si está saturado o falla la red),
 * y arma la ficha con la ropa que se ve en ellas. Usa la misma clave y los mismos modelos que las otras fichas.
 * Un bloqueo por sus filtros de contenido es una respuesta inválida: el problema son esas fotos, no lo que se sabe de la
 * persona. Si no respondió, deja pasar el GeminiApiError. Los logs nunca llevan la clave, el prompt ni lo que vio.
 */
export function createArmarEstiloDeFotos({ apiKey, model, fallbackModel, ...options }: GenerarEstiloConfig): ArmarEstiloDeFotos {
  return async (fotos) => {
    // Lo revisan antes la app y la función: acá es el último lugar donde frenar una consulta que no corresponde.
    if (fotos.length < MIN_FOTOS_VERSION || fotos.length > MAX_FOTOS_VERSION) return { tipo: 'invalida' };
    try {
      const respuesta = await askGemini(
        // Son pocas y hay que distinguir cortes y colores: va el doble de detalle que al elegir los looks. 'HIGH' gasta otra
        // vez el doble, y una miniatura de 200 a 300 px casi no tiene más para mostrar.
        { parts: partesDeVersion(fotos), responseSchema: ESQUEMA_VERSION, mediaResolution: 'MEDIUM' },
        {
          timeoutMs: INTENTO_ARMAR_VERSION_MS,
          logLabel: LOG_ARMAR_VERSION,
          ...options,
          totalBudgetMs: options.totalBudgetMs ?? TOPE_ARMAR_VERSION_MS,
          // Igual que en las otras fichas: los secretos se pegan a mano y pueden traer un espacio o un salto de línea de más.
          apiKey: apiKey.trim(),
          model: model?.trim() || undefined,
          fallbackModel: fallbackModel?.trim() || undefined,
        },
      );
      const resultado = interpretarRespuestaVersion(respuesta.text, fotos.length);
      console.log(`${LOG_ARMAR_VERSION} respondió el modelo ${respuesta.model} con ${fotos.length} fotos: ${resultado.tipo}`);
      return resultado;
    } catch (error) {
      if (!(error instanceof GeminiApiError) || !error.blockReason) throw error;
      console.warn(`${LOG_ARMAR_VERSION} ${error.message}`);
      return { tipo: 'invalida' };
    }
  };
}

function interpretarRespuestaVersion(text: string, cantidad: number): ResultadoFicha {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { tipo: 'invalida' }; // por ejemplo, llegó cortada
  }
  if (typeof raw !== 'object' || raw === null) return { tipo: 'invalida' };
  return parseFichaEstilo({ ...raw, confianza: confianzaSegunLooks(cantidad) });
}
