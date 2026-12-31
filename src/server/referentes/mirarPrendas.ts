import { askGemini, GeminiApiError } from '../../data/ai/geminiClient';
import { parsePrendasDeFoto } from '../../domain/services/prendasDeFoto';
import type { MirarPrendas, ResultadoPrendas } from './contract';
import type { GenerarEstiloConfig } from './generarEstilo';
import { ESQUEMA_PRENDAS, partesDePrendas } from './promptPrendas';

/** Tope total: de los 48 s que tiene la función hasta que contesta la IA, deja lugar para bajar antes la foto. */
export const TOPE_MIRAR_PRENDAS_MS = 36_000;
/** Por intento. Es una sola foto y la respuesta es corta: si tarda más, conviene probar de nuevo. */
const INTENTO_MIRAR_PRENDAS_MS = 12_000;
const LOG_MIRAR_PRENDAS = '[prendas de una foto]';

/**
 * Le muestra a Gemini una foto, en UNA llamada (más los reintentos si está saturado o falla la red), y devuelve la ropa de la
 * persona protagonista. Usa la misma clave y los mismos modelos que las fichas. Un bloqueo por sus filtros de contenido es una
 * lista vacía: repetir el pedido daría lo mismo, así que conviene que quede guardado. Si contestó sin nada escrito es 'invalida': la
 * consulta se gastó. Si no respondió, deja pasar el GeminiApiError. Los logs nunca llevan la clave, el prompt ni lo que vio.
 */
export function createMirarPrendas({ apiKey, model, fallbackModel, ...options }: GenerarEstiloConfig): MirarPrendas {
  return async (foto) => {
    try {
      const respuesta = await askGemini(
        // Con una sola foto, el máximo detalle cuesta poco, y ayuda a ver la camisa que asoma o el corte de un pantalón: las de
        // Pinterest llegan a 736 px.
        { parts: partesDePrendas(foto), responseSchema: ESQUEMA_PRENDAS, mediaResolution: 'HIGH' },
        {
          timeoutMs: INTENTO_MIRAR_PRENDAS_MS,
          logLabel: LOG_MIRAR_PRENDAS,
          ...options,
          totalBudgetMs: options.totalBudgetMs ?? TOPE_MIRAR_PRENDAS_MS,
          // Igual que en las fichas: los secretos se pegan a mano y pueden traer un espacio o un salto de línea de más.
          apiKey: apiKey.trim(),
          model: model?.trim() || undefined,
          fallbackModel: fallbackModel?.trim() || undefined,
        },
      );
      const resultado = interpretarRespuestaPrendas(respuesta.text);
      const detalle = resultado.tipo === 'prendas' ? `${resultado.prendas.length} prendas` : resultado.tipo;
      console.log(`${LOG_MIRAR_PRENDAS} respondió el modelo ${respuesta.model}: ${detalle}`);
      return resultado;
    } catch (error) {
      if (!(error instanceof GeminiApiError)) throw error;
      // Con estado 0 y sin ser de la red, contestó: por un filtro o, por ejemplo, porque llegó al tope de largo.
      const contesto = error.status === 0 && !error.network && apiKey.trim() !== '';
      if (!contesto) throw error;
      console.warn(`${LOG_MIRAR_PRENDAS} ${error.message}`);
      return error.blockReason ? { tipo: 'prendas', prendas: [] } : { tipo: 'invalida' };
    }
  };
}

function interpretarRespuestaPrendas(text: string): ResultadoPrendas {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { tipo: 'invalida' }; // por ejemplo, llegó cortada
  }
  const prendas = parsePrendasDeFoto(raw);
  return prendas ? { tipo: 'prendas', prendas } : { tipo: 'invalida' };
}
