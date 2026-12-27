import { fetchGeminiAnalysis } from './detectGarmentCategory';

const OK = { status: 200, body: { candidates: [{ content: { parts: [{ text: '{}' }] } }] } };
const rejected = (message: string) => ({ status: 400, body: { error: { code: 400, status: 'INVALID_ARGUMENT', message } } });

/** Manda un análisis contra respuestas armadas y devuelve los pedidos que salieron. */
async function send(replies: { status: number; body: unknown }[]) {
  const requests: { contents: { parts: { text?: string }[] }[]; generationConfig: Record<string, unknown> & { responseSchema: { propertyOrdering: string[]; required: string[] } } }[] = [];
  const fetchImpl = (async (_url: string, init: { body: string }) => {
    requests.push(JSON.parse(init.body));
    const { status, body } = replies.shift()!;
    return { ok: status === 200, status, headers: { get: () => null }, json: async () => body };
  }) as unknown as typeof fetch;
  const result = await fetchGeminiAnalysis({ base64: 'AAAA', mimeType: 'image/jpeg' }, { apiKey: 'clave-de-prueba', fetchImpl }).catch((error: Error) => error);
  return { requests, result };
}

describe('pedido a Gemini', () => {
  let warnSpy: jest.SpyInstance;
  beforeEach(() => {
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => warnSpy.mockRestore());

  it('va con temperatura 0', async () => {
    const { requests } = await send([OK]);
    expect(requests).toHaveLength(1);
    expect(requests[0].generationConfig.temperature).toBe(0);
  });

  it('si el modelo no acepta la temperatura, repite el pedido sin ella', async () => {
    const { requests, result } = await send([rejected('Invalid value at generation_config.temperature'), OK]);
    expect(result).toBe('{}');
    expect(requests).toHaveLength(2);
    expect(requests[1].generationConfig).not.toHaveProperty('temperature');
  });

  it('otro error 400 no se repite', async () => {
    const { requests, result } = await send([rejected('API key not valid')]);
    expect(requests).toHaveLength(1);
    expect(result).toBeInstanceOf(Error);
  });

  it('pide los colores antes que el estampado, y todos los campos', async () => {
    const { propertyOrdering, required } = (await send([OK])).requests[0].generationConfig.responseSchema;
    expect(propertyOrdering.indexOf('colores_secundarios')).toBeLessThan(propertyOrdering.indexOf('estampado'));
    expect([...propertyOrdering].sort()).toEqual([...required].sort());
  });
});
