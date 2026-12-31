import { GEMINI_MODEL, GeminiApiError } from '../../data/ai/geminiClient';
import type { MiniaturaLook } from './contract';
import type { GenerarEstiloConfig } from './generarEstilo';
import { createMirarPrendas, TOPE_MIRAR_PRENDAS_MS } from './mirarPrendas';
import { ESQUEMA_PRENDAS, partesDePrendas } from './promptPrendas';

const CLAVE = 'clave-secreta-de-prueba';
const FOTO: MiniaturaLook = { mime: 'image/jpeg', base64: 'fotoEnBase64' };
const PRENDAS = [
  { lugar: 'arriba', tipo: 'buzo', nombre: 'Buzo medio cierre', color: 'Gris', secundarios: [], corte: 'boxy', estampado: 'liso', calzado_tipo: 'no_aplica' },
  { lugar: 'abajo', tipo: 'jean', nombre: 'Jean ancho', color: 'Celeste', secundarios: [], corte: 'baggy', estampado: 'no_se_ve', calzado_tipo: 'no_aplica' },
];

type Reply = { status: number; body: unknown } | 'red';
const responde = (text: string, finishReason = 'STOP'): Reply => ({ status: 200, body: { candidates: [{ content: { parts: [{ text }] }, finishReason }] } });
const exito = (prendas: unknown = PRENDAS) => responde(JSON.stringify({ prendas }));
const saturado = (): Reply => ({ status: 503, body: { error: { code: 503, status: 'UNAVAILABLE', message: 'This model is currently experiencing high demand.' } } });

interface PedidoGemini {
  model: string;
  headers: Record<string, string>;
  body: { contents: { parts: object[] }[]; generationConfig: Record<string, unknown> };
}

/** Arma la consulta contra respuestas falsas y anota los pedidos y las esperas. */
function preparar(replies: Reply[], config: Partial<GenerarEstiloConfig> = {}) {
  const pedidos: PedidoGemini[] = [];
  const esperas: number[] = [];
  const fetchImpl = (async (url: string, init: { headers: Record<string, string>; body: string }) => {
    pedidos.push({ model: /models\/([^:]+):generateContent$/.exec(url)![1], headers: init.headers, body: JSON.parse(init.body) });
    const reply = replies.shift() ?? saturado();
    if (reply === 'red') throw new TypeError('Failed to fetch');
    return { ok: reply.status === 200, status: reply.status, headers: { get: () => null }, json: async () => reply.body };
  }) as unknown as typeof fetch;
  const sleep = async (ms: number) => {
    esperas.push(ms);
  };
  return { mirar: createMirarPrendas({ apiKey: CLAVE, fetchImpl, sleep, ...config }), pedidos, esperas };
}

let logSpy: jest.SpyInstance;
let warnSpy: jest.SpyInstance;
beforeEach(() => {
  logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  logSpy.mockRestore();
  warnSpy.mockRestore();
});
const logs = () => [...logSpy.mock.calls, ...warnSpy.mock.calls].flat().join('\n');

describe('createMirarPrendas', () => {
  it('en una sola llamada, con temperatura 0, manda la foto y devuelve las prendas', async () => {
    const { mirar, pedidos } = preparar([exito()]);
    expect(await mirar(FOTO)).toEqual({
      tipo: 'prendas',
      prendas: [
        { lugar: 'arriba', tipo: 'buzo', nombre: 'Buzo medio cierre', color: { name: 'Gris', hex: '#8E8E93' }, secundarios: [], corte: 'boxy', estampado: 'liso' },
        { lugar: 'abajo', tipo: 'jean', nombre: 'Jean ancho', color: { name: 'Celeste', hex: '#9CC3E6' }, secundarios: [], corte: 'baggy' },
      ],
    });
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].model).toBe(GEMINI_MODEL);
    expect(pedidos[0].body.contents).toEqual([{ parts: partesDePrendas(FOTO) }]);
    expect(pedidos[0].body.generationConfig).toEqual({
      temperature: 0,
      mediaResolution: 'MEDIA_RESOLUTION_HIGH',
      responseMimeType: 'application/json',
      responseSchema: ESQUEMA_PRENDAS,
    });
  });

  it.each([
    ['ninguna', []],
    ['una sola', PRENDAS.slice(1)],
  ])('si la IA distingue %s, es una lista vacía y no insiste', async (_, prendas) => {
    const { mirar, pedidos } = preparar([exito(prendas)]);
    expect(await mirar(FOTO)).toEqual({ tipo: 'prendas', prendas: [] });
    expect(pedidos).toHaveLength(1);
  });

  it.each([
    ['promptFeedback', { status: 200, body: { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } } }],
    ['finishReason sin texto', { status: 200, body: { candidates: [{ finishReason: 'SAFETY' }] } }],
    ['finishReason con el texto cortado', responde('{"prendas":[', 'SPII')],
  ] as [string, Reply][])('un bloqueo de Gemini (%s) es una lista vacía, y no insiste', async (_, reply) => {
    const { mirar, pedidos } = preparar([reply], { fallbackModel: 'respaldo' });
    expect(await mirar(FOTO)).toEqual({ tipo: 'prendas', prendas: [] });
    expect(pedidos).toHaveLength(1);
  });

  it.each([
    ['cortada', '{"prendas":[{"lugar":"arriba","tipo":"bu'],
    ['que no es un objeto', 'null'],
    ['que es una lista', JSON.stringify(PRENDAS)],
    ['sin las prendas', '{}'],
  ])('una respuesta %s es inválida, y no insiste', async (_, text) => {
    const { mirar, pedidos } = preparar([responde(text)]);
    expect(await mirar(FOTO)).toEqual({ tipo: 'invalida' });
    expect(pedidos).toHaveLength(1);
  });

  it.each(['RECITATION', 'MAX_TOKENS'])('si contestó sin nada escrito (%s) es inválida: la consulta se gastó, y no insiste', async (finishReason) => {
    const { mirar, pedidos } = preparar([{ status: 200, body: { candidates: [{ finishReason }] } }]);
    expect(await mirar(FOTO)).toEqual({ tipo: 'invalida' });
    expect(pedidos).toHaveLength(1);
  });

  it('una clave que falta o que no sirve no es una consulta gastada: lanza el error', async () => {
    await expect(preparar([], { apiKey: ' ' }).mirar(FOTO)).rejects.toMatchObject({ name: 'GeminiApiError' });
    const rechazada: Reply = { status: 400, body: { error: { code: 400, status: 'INVALID_ARGUMENT', message: 'API key not valid.' } } };
    await expect(preparar([rechazada]).mirar(FOTO)).rejects.toMatchObject({ name: 'GeminiApiError', status: 400 });
  });

  it('reintenta ante un 503 y un corte de red', async () => {
    const { mirar, pedidos, esperas } = preparar([saturado(), 'red', exito()]);
    expect((await mirar(FOTO)).tipo).toBe('prendas');
    expect(pedidos).toHaveLength(3);
    expect(esperas).toEqual([2_000, 5_000]);
  });

  it('si el principal sigue saturado prueba el de respaldo, y si nadie responde lanza el error', async () => {
    const config = { model: ' principal ', fallbackModel: 'respaldo\n', retryDelaysMs: [10] };
    const { mirar, pedidos } = preparar([saturado(), saturado(), exito()], config);
    expect((await mirar(FOTO)).tipo).toBe('prendas');
    expect(pedidos.map((pedido) => pedido.model)).toEqual(['principal', 'principal', 'respaldo']);

    const error = await preparar([], config).mirar(FOTO).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GeminiApiError);
    expect((error as GeminiApiError).saturated).toBe(true);
  });

  it('un modelo que se cuelga no pasa del tope total, y el de respaldo llega a probarse', async () => {
    jest.useFakeTimers();
    try {
      const inicio = Date.now();
      const modelos: string[] = [];
      const colgado = ((url: string, init: { signal: AbortSignal }) => {
        modelos.push(url.includes('/respaldo:') ? 'respaldo' : 'principal');
        return new Promise((_, reject) => {
          init.signal.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })));
        });
      }) as unknown as typeof fetch;
      let fin = 0;
      const mirar = createMirarPrendas({ apiKey: CLAVE, model: 'principal', fallbackModel: 'respaldo', fetchImpl: colgado });
      const error = mirar(FOTO).catch((e: unknown) => {
        fin = Date.now();
        return e;
      });
      await jest.advanceTimersByTimeAsync(TOPE_MIRAR_PRENDAS_MS * 3);
      expect(await error).toBeInstanceOf(GeminiApiError);
      expect(fin - inicio).toBeLessThanOrEqual(TOPE_MIRAR_PRENDAS_MS);
      expect(modelos).toEqual(['principal', 'principal', 'respaldo']);
    } finally {
      jest.useRealTimers();
    }
  });

  it('ni la clave, ni el prompt, ni la foto, ni lo que vio salen en los logs o en los errores', async () => {
    const suspendida: Reply = { status: 403, body: { error: { code: 403, status: 'PERMISSION_DENIED', message: `Consumer 'api_key:${CLAVE}' has been suspended.` } } };
    const { mirar, pedidos } = preparar([saturado(), suspendida], { apiKey: ` ${CLAVE}\n` });
    const error = (await mirar(FOTO).catch((e: unknown) => e)) as GeminiApiError;
    expect(error.status).toBe(403);
    expect(`${error.message}\n${error.stack}\n${JSON.stringify(error)}`).not.toContain(CLAVE);
    expect(pedidos[0].headers['x-goog-api-key']).toBe(CLAVE);

    await preparar([exito()]).mirar(FOTO);
    await preparar([responde('{"prendas":')]).mirar(FOTO);
    expect(logs()).toContain(': 2 prendas');
    expect(logs()).toContain(': invalida');
    for (const privado of [CLAVE, 'Reglas', FOTO.base64, 'Buzo', 'Celeste']) expect(logs()).not.toContain(privado);
  });
});
