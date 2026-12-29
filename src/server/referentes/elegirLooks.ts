import { askGemini, GeminiApiError } from '../../data/ai/geminiClient';
import { parseLooksYFicha } from '../../domain/services/looksReferente';
import { MAX_LOOKS, MIN_LOOKS_PARA_FICHA, type ElegirLooksYFicha, type LooksYFicha } from './contract';
import type { GenerarEstiloConfig } from './generarEstilo';
import { ESQUEMA_LOOKS, partesDeLooks } from './promptLooks';

/** Tope total: antes la función busca y descarga las fotos, y si no alcanzan todavía tiene que pedir la ficha de texto. */
export const TOPE_ELEGIR_LOOKS_MS = 24_000;
/**
 * Por intento. La respuesta ronda los 2.000 tokens (una línea por foto y la ficha): un Flash-Lite la escribe en menos de
 * 10 s. Si el modelo principal se cuelga, al alternativo le quedan 9.
 */
const INTENTO_ELEGIR_LOOKS_MS = 15_000;
const LOG_ELEGIR_LOOKS = '[looks de referente]';

const SIN_LOOKS: LooksYFicha = { elegidas: [], ficha: null };

/**
 * Le muestra a Gemini todas las miniaturas en UNA llamada (más los reintentos si está saturado o falla la red): elige los
 * looks y arma la ficha con la ropa que se ve en ellos. Usa la misma clave y los mismos modelos que la ficha de texto.
 * Sin elegidas = ninguna sirve, o sus filtros de contenido no quisieron mirarlas: repetir el pedido daría lo mismo. Si no
 * respondió o no se entiende, lanza un GeminiApiError. Los logs nunca llevan la clave, el prompt, los títulos ni el nombre.
 */
export function createElegirLooksYFicha({ apiKey, model, fallbackModel, ...options }: GenerarEstiloConfig): ElegirLooksYFicha {
  return async (persona, candidatas) => {
    if (candidatas.length === 0) return SIN_LOOKS;
    try {
      const respuesta = await askGemini(
        // Son miniaturas: más detalle que 'LOW' solo gastaría más y tardaría más.
        { parts: partesDeLooks(persona, candidatas), responseSchema: ESQUEMA_LOOKS, mediaResolution: 'LOW' },
        {
          timeoutMs: INTENTO_ELEGIR_LOOKS_MS,
          logLabel: LOG_ELEGIR_LOOKS,
          ...options,
          totalBudgetMs: options.totalBudgetMs ?? TOPE_ELEGIR_LOOKS_MS,
          // Igual que en la ficha: los secretos se pegan a mano y pueden traer un espacio o un salto de línea de más.
          apiKey: apiKey.trim(),
          model: model?.trim() || undefined,
          fallbackModel: fallbackModel?.trim() || undefined,
        },
      );
      const looks = interpretarRespuestaLooks(respuesta.text, candidatas.length);
      const conFicha = looks.ficha ? 'con ficha' : 'sin ficha';
      console.log(`${LOG_ELEGIR_LOOKS} respondió el modelo ${respuesta.model}: quedaron ${looks.elegidas.length} de ${candidatas.length}, ${conFicha}`);
      return looks;
    } catch (error) {
      if (!(error instanceof GeminiApiError) || !error.blockReason) throw error;
      console.warn(`${LOG_ELEGIR_LOOKS} ${error.message}`);
      return SIN_LOOKS;
    }
  };
}

function interpretarRespuestaLooks(text: string, cantidad: number): LooksYFicha {
  let raw: unknown = null;
  try {
    raw = JSON.parse(text);
  } catch {
    // Por ejemplo, llegó cortada: queda en null, que tampoco se entiende.
  }
  const looks = parseLooksYFicha(raw, { cantidad, maximo: MAX_LOOKS, minimoParaFicha: MIN_LOOKS_PARA_FICHA });
  if (!looks) throw new GeminiApiError(0, 'Gemini devolvió una selección de looks que no se entiende.');
  return looks;
}
