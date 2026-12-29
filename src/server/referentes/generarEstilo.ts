import { askGemini, GeminiApiError, type GeminiOptions } from '../../data/ai/geminiClient';
import type { ResultadoFicha } from '../../domain/entities/FichaEstilo';
import { parseFichaEstilo } from '../../domain/services/fichaReferente';
import type { GenerarEstilo } from './contract';
import { ESQUEMA_FICHA_REFERENTE, promptReferente } from './promptReferente';

/** Tope total por ficha: iOS corta los pedidos a los 60 s, y antes y después la función consulta Wikipedia y la base. */
export const TOPE_GENERAR_ESTILO_MS = 40_000;
/** Por intento. Es más que en las prendas: acá la respuesta es larga y el modelo alternativo puede ser más lento. */
const INTENTO_GENERAR_ESTILO_MS = 20_000;
const LOG_GENERAR_ESTILO = '[ficha de referente]';

/** Clave y modelos (vacío = el modelo por defecto; sin alternativo = no se prueba otro). Lo demás es para las pruebas. */
export interface GenerarEstiloConfig extends Pick<GeminiOptions, 'fetchImpl' | 'sleep' | 'retryDelaysMs' | 'totalBudgetMs'> {
  apiKey: string;
  model?: string;
  fallbackModel?: string;
}

/**
 * Le pide a Gemini cómo se viste una persona, con UNA llamada (más los reintentos si está saturado o falla la red).
 * Si no respondió, deja pasar el GeminiApiError. Un bloqueo por sus filtros de contenido es "sin información": repetir el
 * pedido daría lo mismo. Los logs nunca llevan la clave, el prompt ni el nombre de la persona.
 */
export function createGenerarEstilo({ apiKey, model, fallbackModel, ...options }: GenerarEstiloConfig): GenerarEstilo {
  return async (persona) => {
    try {
      const respuesta = await askGemini(
        { parts: [{ text: promptReferente(persona) }], responseSchema: ESQUEMA_FICHA_REFERENTE },
        {
          timeoutMs: INTENTO_GENERAR_ESTILO_MS,
          logLabel: LOG_GENERAR_ESTILO,
          ...options,
          totalBudgetMs: options.totalBudgetMs ?? TOPE_GENERAR_ESTILO_MS,
          // Los secretos se pegan a mano en el panel: un espacio o un salto de línea de más no puede romper el pedido.
          apiKey: apiKey.trim(),
          model: model?.trim() || undefined,
          fallbackModel: fallbackModel?.trim() || undefined,
        },
      );
      const resultado = interpretarRespuestaFicha(respuesta.text);
      console.log(`${LOG_GENERAR_ESTILO} respondió el modelo ${respuesta.model}: ${resultado.tipo}`);
      return resultado;
    } catch (error) {
      if (!(error instanceof GeminiApiError) || !error.blockReason) throw error;
      console.warn(`${LOG_GENERAR_ESTILO} ${error.message}`);
      return { tipo: 'sin-informacion' };
    }
  };
}

function interpretarRespuestaFicha(text: string): ResultadoFicha {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { tipo: 'invalida' }; // por ejemplo, llegó cortada
  }
  return parseFichaEstilo(raw);
}
