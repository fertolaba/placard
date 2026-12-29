/**
 * Cliente de Gemini: el pedido HTTP, los reintentos y el modelo de respaldo. Lo usan la detección de prendas (en la app)
 * y la ficha de los referentes (en la Edge Function, que corre en Deno): acá no puede entrar nada de React Native, Expo
 * ni variables de entorno. La clave llega por parámetro y nunca aparece en logs ni en errores.
 */

export type GeminiPart = { text: string } | { inline_data: { mime_type: string; data: string } };

/** Lo que cambia de un pedido a otro: qué se manda y con qué esquema tiene que responder. */
export interface GeminiRequest {
  parts: GeminiPart[];
  responseSchema: object;
  /**
   * Con cuánto detalle mira las fotos (sin valor = lo que decida el modelo). En los modelos Gemini 3 y 4, 'LOW' gasta 280
   * tokens por foto en vez de 1120: para una miniatura alcanza, y contesta antes.
   */
  mediaResolution?: 'LOW' | 'MEDIUM' | 'HIGH';
}

export interface GeminiOptions {
  apiKey: string;
  /** Modelo principal (vacío o sin valor = GEMINI_MODEL). */
  model?: string;
  /** Modelo alternativo: se prueba UNA vez si el principal sigue saturado después de los reintentos. */
  fallbackModel?: string;
  timeoutMs?: number;
  /**
   * Tope total entre intentos, esperas y modelo alternativo (sin valor = sin tope). Si la próxima espera no entra, no se
   * espera más y se pasa al alternativo; ningún intento dura más de lo que queda.
   */
  totalBudgetMs?: number;
  /** Cómo empiezan sus logs (por defecto GEMINI_LOG_LABEL). */
  logLabel?: string;
  fetchImpl?: typeof fetch;
  /** Esperas entre reintentos del modelo principal (por defecto RETRY_DELAYS_MS). */
  retryDelaysMs?: readonly number[];
  sleep?: (ms: number) => Promise<void>;
  /** Se llama antes de cada reintento (y antes de probar el alternativo): la pantalla avisa "reintentando". */
  onRetry?: () => void;
}

// gemini-1.5-flash ya fue dado de baja por Google. Flash-Lite es el modelo más rápido y barato, y alcanza para esto.
export const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const GEMINI_TIMEOUT_MS = 15_000;
const GEMINI_LOG_LABEL = '[Gemini]';
/** Hasta 3 reintentos con espera creciente cuando Gemini está saturado o falla la red. */
export const RETRY_DELAYS_MS: readonly number[] = [2_000, 5_000, 10_000];
/** Tope al retryDelay que pide Gemini, para que la pantalla no quede esperando minutos. */
export const MAX_RETRY_DELAY_MS = 30_000;
/** Con tope total: lo mínimo que tiene que quedar para que valga la pena otro intento. También se le guarda al alternativo. */
export const GEMINI_MIN_ATTEMPT_MS = 5_000;

const geminiSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

interface GeminiErrorExtra {
  /** El "status" del cuerpo del error ("UNAVAILABLE", "RESOURCE_EXHAUSTED"). */
  apiStatus?: string;
  /** Cuánto pidió Gemini esperar antes de reintentar (retryDelay o Retry-After), en milisegundos. */
  retryDelayMs?: number;
  /** No hubo respuesta: sin conexión o se pasó el tiempo de espera. */
  network?: boolean;
  /** Gemini no quiso responder por sus filtros de contenido ("SAFETY", "PROHIBITED_CONTENT"…). */
  blockReason?: string;
}

const GEMINI_SATURATION_PATTERN = /high demand|overloaded|UNAVAILABLE|RESOURCE_EXHAUSTED/i;

export class GeminiApiError extends Error {
  public readonly apiStatus?: string;
  public readonly retryDelayMs?: number;
  public readonly network: boolean;
  public readonly blockReason?: string;

  constructor(
    public readonly status: number,
    message: string,
    extra: GeminiErrorExtra = {},
  ) {
    super(message);
    Object.setPrototypeOf(this, GeminiApiError.prototype);
    this.name = 'GeminiApiError';
    this.apiStatus = extra.apiStatus;
    this.retryDelayMs = extra.retryDelayMs;
    this.network = extra.network ?? false;
    this.blockReason = extra.blockReason;
  }

  /** El modelo está con mucha demanda o se acabó la cuota del momento (503, 429 o el texto que lo dice). */
  get saturated(): boolean {
    return this.status === 503 || this.status === 429 || GEMINI_SATURATION_PATTERN.test(`${this.apiStatus ?? ''} ${this.message}`);
  }

  /** Vale la pena volver a intentar: saturación o error de red. Una clave inválida o una foto rechazada, no. */
  get retriable(): boolean {
    return this.saturated || this.network;
  }
}

interface GeminiResponse {
  error?: { code?: number; message?: string; status?: string; details?: { retryDelay?: unknown }[] };
  promptFeedback?: { blockReason?: string };
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
}

/** Los finishReason que son un filtro de contenido (RECITATION, MAX_TOKENS y los demás no lo son). */
const GEMINI_BLOCKED_FINISH_REASONS = ['SAFETY', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'ESCALATION'];

function geminiBlockReasonOf(json: GeminiResponse | null): string | null {
  if (json?.promptFeedback?.blockReason) return json.promptFeedback.blockReason;
  const finishReason = json?.candidates?.[0]?.finishReason;
  return finishReason && GEMINI_BLOCKED_FINISH_REASONS.includes(finishReason) ? finishReason : null;
}

/** "12s" o "1.5s" → milisegundos; null si no se entiende. */
function parseGeminiDuration(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(value.trim());
  return match ? Math.round(Number(match[1]) * 1000) : null;
}

/** El retryDelay del cuerpo (google.rpc.RetryInfo) o, si no viene, el encabezado Retry-After en segundos. */
function geminiRetryDelayOf(json: GeminiResponse | null, response: Response): number | undefined {
  for (const detail of json?.error?.details ?? []) {
    const ms = parseGeminiDuration(detail?.retryDelay);
    if (ms !== null) return ms;
  }
  const header = Number(response.headers?.get?.('retry-after'));
  return Number.isFinite(header) && header > 0 ? header * 1000 : undefined;
}

/** Lo que mejora el pedido, pero no hace falta para que ande. */
interface GeminiExtras {
  temperature?: number;
  mediaResolution?: string;
}

/** Cómo nombra Gemini cada extra cuando un modelo no lo acepta ("Invalid value at generation_config.temperature"). */
const GEMINI_EXTRA_PATTERNS: Record<keyof GeminiExtras, RegExp> = {
  temperature: /temperature/i,
  mediaResolution: /media[ _]?resolution/i,
};

/** Temperatura 0: el mismo pedido tiene que dar lo mismo. Google la dio por obsoleta y los modelos nuevos la ignoran. */
const geminiExtrasOf = ({ mediaResolution }: GeminiRequest): GeminiExtras => ({
  temperature: 0,
  ...(mediaResolution ? { mediaResolution: `MEDIA_RESOLUTION_${mediaResolution}` } : {}),
});

/** Hace UN pedido y devuelve el texto JSON que respondió el modelo. Si no acepta uno de los extras, lo repite sin ese. */
export async function fetchGeminiText(request: GeminiRequest, options: GeminiOptions, deadline = Infinity): Promise<string> {
  const extras = geminiExtrasOf(request);
  for (;;) {
    try {
      return await requestGeminiText(request, options, deadline, extras);
    } catch (error) {
      const rejected = (Object.keys(extras) as (keyof GeminiExtras)[]).find(
        (extra) => error instanceof GeminiApiError && error.status === 400 && GEMINI_EXTRA_PATTERNS[extra].test(error.message),
      );
      if (!rejected) throw error;
      delete extras[rejected]; // cada vuelta saca uno: no puede repetirse para siempre
      console.warn(`${options.logLabel ?? GEMINI_LOG_LABEL} ${options.model ?? GEMINI_MODEL} no acepta "${rejected}"; va sin eso.`);
    }
  }
}

async function requestGeminiText(
  request: GeminiRequest,
  options: GeminiOptions,
  deadline: number,
  extras: GeminiExtras,
): Promise<string> {
  if (!options.apiKey) throw new GeminiApiError(0, 'Falta la clave de la API de Gemini.');

  const doFetch = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeoutMs = Math.max(0, Math.min(options.timeoutMs ?? GEMINI_TIMEOUT_MS, deadline - Date.now()));
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const timedOut = () => new GeminiApiError(0, 'Gemini tardó demasiado en responder.', { network: true });
  try {
    // La clave va en un encabezado y no en la URL, así no queda en logs de red.
    const response = await doFetch(`${GEMINI_ENDPOINT}/${options.model ?? GEMINI_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': options.apiKey },
      body: JSON.stringify({
        contents: [{ parts: request.parts }],
        generationConfig: { ...extras, responseMimeType: 'application/json', responseSchema: request.responseSchema },
      }),
      signal: controller.signal,
    });
    const json = (await response.json().catch(() => null)) as GeminiResponse | null;
    if (json === null && controller.signal.aborted) throw timedOut(); // se cortó mientras llegaba la respuesta
    if (!response.ok) {
      // Algunos errores de Google citan la clave ("Consumer 'api_key:…' has been suspended").
      const message = (json?.error?.message ?? `Gemini respondió ${response.status}.`).split(options.apiKey).join('[clave]');
      throw new GeminiApiError(response.status, message, {
        apiStatus: json?.error?.status,
        retryDelayMs: geminiRetryDelayOf(json, response),
      });
    }
    const blockReason = geminiBlockReasonOf(json);
    if (blockReason) throw new GeminiApiError(0, `Gemini no quiso responder (${blockReason}).`, { blockReason });
    const text = json?.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
    if (text === '') throw new GeminiApiError(0, 'Gemini no devolvió ninguna respuesta.');
    return text;
  } catch (error) {
    if (error instanceof GeminiApiError) throw error;
    if (error instanceof Error && error.name === 'AbortError') throw timedOut();
    throw new GeminiApiError(0, 'No se pudo conectar con Gemini.', { network: true });
  } finally {
    clearTimeout(timer);
  }
}

/** Un modelo con hasta RETRY_DELAYS_MS.length reintentos si está saturado o falla la red, mientras entren antes de `deadline`. */
async function fetchGeminiWithRetries(request: GeminiRequest, options: GeminiOptions, model: string, deadline: number): Promise<string> {
  const label = options.logLabel ?? GEMINI_LOG_LABEL;
  const delays = options.retryDelaysMs ?? RETRY_DELAYS_MS;
  const sleep = options.sleep ?? geminiSleep;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetchGeminiText(request, { ...options, model }, deadline);
    } catch (error) {
      if (!(error instanceof GeminiApiError) || !error.retriable || attempt >= delays.length) throw error;
      // Se respeta lo que pide Gemini, pero nunca menos que la espera creciente ni más que el tope.
      const wait = Math.max(delays[attempt], Math.min(error.retryDelayMs ?? 0, MAX_RETRY_DELAY_MS));
      if (Date.now() + wait + GEMINI_MIN_ATTEMPT_MS > deadline) {
        console.warn(`${label} ${model} no respondió (${error.status || 'red'}: ${error.message}). No queda tiempo para otro reintento.`);
        throw error;
      }
      console.warn(`${label} ${model} no respondió (${error.status || 'red'}: ${error.message}). Reintento ${attempt + 1} de ${delays.length} en ${wait / 1000} s.`);
      options.onRetry?.();
      await sleep(wait);
    }
  }
}

/**
 * Hace el pedido al modelo principal con reintentos; si sigue saturado y hay un modelo alternativo, lo prueba una vez
 * con el mismo pedido. Con tope total también lo prueba si el principal se colgó: no hubo tiempo para insistirle más.
 * Devuelve el texto y qué modelo respondió.
 */
export async function askGemini(request: GeminiRequest, options: GeminiOptions): Promise<{ text: string; model: string }> {
  const primary = options.model || GEMINI_MODEL;
  const fallback = options.fallbackModel && options.fallbackModel !== primary ? options.fallbackModel : null;
  const deadline = Date.now() + (options.totalBudgetMs ?? Infinity);
  try {
    // El principal no puede gastarse el tiempo del alternativo.
    const primaryDeadline = fallback ? deadline - GEMINI_MIN_ATTEMPT_MS : deadline;
    return { text: await fetchGeminiWithRetries(request, options, primary, primaryDeadline), model: primary };
  } catch (error) {
    if (!(error instanceof GeminiApiError) || !fallback || !(error.saturated || (deadline !== Infinity && error.retriable))) throw error;
    console.warn(`${options.logLabel ?? GEMINI_LOG_LABEL} ${primary} sigue ${error.saturated ? 'saturado' : 'sin responder'} después de los reintentos; pruebo con ${fallback}.`);
    options.onRetry?.();
    return { text: await fetchGeminiText(request, { ...options, model: fallback }, deadline), model: fallback };
  }
}
