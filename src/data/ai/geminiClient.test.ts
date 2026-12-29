import { askGemini, GEMINI_MIN_ATTEMPT_MS, GeminiApiError, type GeminiOptions, type GeminiRequest } from './geminiClient';

const PEDIDO = { parts: [{ text: 'hola' }], responseSchema: { type: 'OBJECT' } };

/** Un reloj que solo avanza con las esperas y con lo que tarda cada pedido. */
let ahora = 0;
let nowSpy: jest.SpyInstance;
let warnSpy: jest.SpyInstance;
beforeEach(() => {
  ahora = 1_000_000;
  nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => ahora);
  warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  nowSpy.mockRestore();
  warnSpy.mockRestore();
});

/** Siempre saturado; cada pedido tarda `demoraMs`. */
async function preguntar(options: Partial<GeminiOptions>, demoraMs = 1_000, retryDelay?: string) {
  const inicio = ahora;
  const modelos: string[] = [];
  const esperas: number[] = [];
  const fetchImpl = (async (url: string) => {
    modelos.push(/models\/([^:]+):/.exec(url)![1]);
    ahora += demoraMs;
    const error = { code: 503, status: 'UNAVAILABLE', message: 'high demand', details: retryDelay ? [{ retryDelay }] : [] };
    return { ok: false, status: 503, headers: { get: () => null }, json: async () => ({ error }) };
  }) as unknown as typeof fetch;
  const sleep = async (ms: number) => {
    esperas.push(ms);
    ahora += ms;
  };
  const error = await askGemini(PEDIDO, { apiKey: 'clave', model: 'principal', fetchImpl, sleep, ...options }).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(GeminiApiError);
  return { modelos, esperas, total: ahora - inicio };
}

describe('configuración del pedido', () => {
  /** La configuración que se mandó en cada intento; los `rechazos` son los mensajes de los primeros, que dan 400. */
  async function enviar(pedido: GeminiRequest, ...rechazos: string[]) {
    const configs: Record<string, unknown>[] = [];
    const fetchImpl = (async (_url: string, init: { body: string }) => {
      configs.push(JSON.parse(init.body).generationConfig);
      const message = rechazos.shift();
      const body = message ? { error: { code: 400, message } } : { candidates: [{ content: { parts: [{ text: '{}' }] } }] };
      return { ok: !message, status: message ? 400 : 200, headers: { get: () => null }, json: async () => body };
    }) as unknown as typeof fetch;
    await askGemini(pedido, { apiKey: 'clave', fetchImpl });
    return configs;
  }

  it('la resolución de las fotos va solo si se pide: el pedido de las prendas no cambia', async () => {
    expect(Object.keys((await enviar(PEDIDO))[0])).toEqual(['temperature', 'responseMimeType', 'responseSchema']);
    expect((await enviar({ ...PEDIDO, mediaResolution: 'LOW' }))[0]).toMatchObject({ temperature: 0, mediaResolution: 'MEDIA_RESOLUTION_LOW' });
  });

  it('saca de a uno lo que el modelo no acepta', async () => {
    const configs = await enviar({ ...PEDIDO, mediaResolution: 'LOW' }, 'Invalid value at generation_config.temperature', 'Media resolution is not supported.');
    expect(configs.map((config) => Object.keys(config))).toEqual([
      ['temperature', 'mediaResolution', 'responseMimeType', 'responseSchema'],
      ['mediaResolution', 'responseMimeType', 'responseSchema'],
      ['responseMimeType', 'responseSchema'],
    ]);
  });
});

describe('tope total de tiempo', () => {
  it('sin tope hace todas las esperas, como siempre', async () => {
    const { modelos, esperas } = await preguntar({ fallbackModel: 'respaldo' });
    expect(esperas).toEqual([2_000, 5_000, 10_000]);
    expect(modelos).toEqual(['principal', 'principal', 'principal', 'principal', 'respaldo']);
  });

  it('si la próxima espera no entra, no espera más y pasa al de respaldo', async () => {
    const { modelos, esperas, total } = await preguntar({ fallbackModel: 'respaldo', totalBudgetMs: 20_000 });
    expect(esperas).toEqual([2_000, 5_000]);
    expect(modelos).toEqual(['principal', 'principal', 'principal', 'respaldo']);
    expect(total).toBeLessThanOrEqual(20_000);
  });

  it('un retryDelay más largo que el tope no se espera', async () => {
    expect((await preguntar({ fallbackModel: 'respaldo', totalBudgetMs: 20_000 }, 1_000, '30s')).modelos).toEqual(['principal', 'respaldo']);
    expect((await preguntar({ totalBudgetMs: 20_000 }, 1_000, '30s')).esperas).toEqual([]);
  });

  it('el principal le deja tiempo al de respaldo', async () => {
    const { modelos, total } = await preguntar({ fallbackModel: 'respaldo', totalBudgetMs: 12_000 }, 3_000);
    expect(modelos).toEqual(['principal', 'respaldo']); // otro intento entraba, pero dejaba menos de GEMINI_MIN_ATTEMPT_MS
    expect(12_000 - (total - 3_000)).toBeGreaterThanOrEqual(GEMINI_MIN_ATTEMPT_MS);
  });
});
