import { askGemini, GeminiApiError } from '../../data/ai/geminiClient';
import { LOOKS_A_LA_VISTA } from '../../domain/entities/Referente';
import { parseLooksYFicha } from '../../domain/services/looksReferente';
import { MAX_LOOKS, MIN_LOOKS_PARA_FICHA, type CandidataConMiniatura, type ElegirLooksYFicha, type LooksYFicha } from './contract';
import type { GenerarEstiloConfig } from './generarEstilo';
import { ESQUEMA_LOOKS, partesDeLooks } from './promptLooks';

/** Tope total: antes la función busca y descarga las fotos, y si no alcanzan todavía tiene que pedir la ficha de texto. */
export const TOPE_ELEGIR_LOOKS_MS = 24_000;
/**
 * Por intento. La respuesta, con las 40 fotos anotadas y la ficha, no llega a los 2.000 tokens: un Flash-Lite la escribe en
 * menos de 10 s. Si el modelo principal se cuelga, al alternativo le quedan 9.
 */
const INTENTO_ELEGIR_LOOKS_MS = 15_000;
const LOG_ELEGIR_LOOKS = '[looks de referente]';

/** Los lugares, en la lista que se mandó, de las que no nombran a nadie. */
const lugaresSinNombre = (candidatas: readonly CandidataConMiniatura[]): ReadonlySet<number> =>
  new Set(candidatas.flatMap(({ sinNombre }, lugar) => (sinNombre ? [lugar] : [])));

/**
 * Solo para cuando la IA no quiso mirarlas: las primeras que nombran a la persona. Si ninguna la nombra, las primeras y listo,
 * porque unos looks vacíos quedarían guardados así.
 */
function looksSinMirar(candidatas: readonly CandidataConMiniatura[]): LooksYFicha {
  const sinNombre = lugaresSinNombre(candidatas);
  const lugares = candidatas.map((_, lugar) => lugar);
  const conNombre = lugares.filter((lugar) => !sinNombre.has(lugar));
  return { elegidas: (conNombre.length > 0 ? conNombre : lugares).slice(0, LOOKS_A_LA_VISTA), ficha: null };
}

/**
 * Le muestra a Gemini todas las miniaturas en UNA llamada (más los reintentos si está saturado o falla la red): elige los
 * looks y arma la ficha con la ropa que se ve en ellos. Usa la misma clave y los mismos modelos que la ficha de texto.
 * Si eligió pocos se completan (ver parseLooksYFicha): sin elegidas = no sirve ninguna. Si sus filtros de contenido no quisieron
 * mirarlas, repetir el pedido daría lo mismo: van las primeras, sin ficha (ver looksSinMirar). Si no respondió o no se
 * entiende, lanza un GeminiApiError. Los logs nunca llevan la clave, el prompt, los textos ni el nombre.
 */
export function createElegirLooksYFicha({ apiKey, model, fallbackModel, ...options }: GenerarEstiloConfig): ElegirLooksYFicha {
  return async (persona, candidatas) => {
    if (candidatas.length === 0) return { elegidas: [], ficha: null };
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
      const looks = interpretarRespuestaLooks(respuesta.text, candidatas);
      const conFicha = looks.ficha ? 'con ficha' : 'sin ficha';
      console.log(`${LOG_ELEGIR_LOOKS} respondió el modelo ${respuesta.model}: quedaron ${looks.elegidas.length} de ${candidatas.length}, ${conFicha}`);
      return looks;
    } catch (error) {
      if (!(error instanceof GeminiApiError) || !error.blockReason) throw error;
      console.warn(`${LOG_ELEGIR_LOOKS} ${error.message}`);
      return looksSinMirar(candidatas);
    }
  };
}

function interpretarRespuestaLooks(text: string, candidatas: readonly CandidataConMiniatura[]): LooksYFicha {
  let raw: unknown = null;
  try {
    raw = JSON.parse(text);
  } catch {
    // Por ejemplo, llegó cortada: queda en null, que tampoco se entiende.
  }
  const looks = parseLooksYFicha(raw, {
    cantidad: candidatas.length,
    maximo: MAX_LOOKS,
    minimoParaFicha: MIN_LOOKS_PARA_FICHA,
    sinNombre: lugaresSinNombre(candidatas),
  });
  if (!looks) throw new GeminiApiError(0, 'Gemini devolvió una selección de looks que no se entiende.');
  return looks;
}
