import { GEMINI_MODEL, GeminiApiError } from '../../data/ai/geminiClient';
import { createGenerarEstilo, TOPE_GENERAR_ESTILO_MS, type GenerarEstiloConfig } from './generarEstilo';

const CLAVE = 'clave-secreta-de-prueba';
const PERSONA = { nombre: 'Persona de Prueba', ocupacion: 'cantante', resumenWikipedia: 'Es una cantante argentina.' };

const ANALISIS = {
  confianza: 'media',
  estilo: 'Minimal',
  etiquetas: ['Minimal'],
  resumen: 'Prendas lisas y neutras de líneas limpias',
  claves: [
    { titulo: 'Todo liso', descripcion: 'Sin logos ni estampas.' },
    { titulo: 'Neutros', descripcion: 'Negro, blanco y gris.' },
    { titulo: 'Líneas rectas', descripcion: 'Pantalones rectos y camisas simples.' },
  ],
  paleta: ['Negro', 'Blanco', 'Gris'],
  prendas: [
    { nombre: 'Camisa blanca', categoria: 'arriba', color: 'Blanco', corte: 'regular' },
    { nombre: 'Pantalón negro', categoria: 'abajo', color: 'Negro', corte: 'straight' },
    { nombre: 'Sweater gris', categoria: 'arriba', color: 'Gris', corte: 'regular' },
    { nombre: 'Zapatos negros', categoria: 'calzado', color: 'Negro', corte: 'no_aplica' },
  ],
  formalidad: 'clasico',
  formalidad_min: 'clasico',
  formalidad_max: 'casual',
  estampas: 'solo-liso',
};

type Reply = { status: number; body: unknown } | 'red';
const responde = (text: string, finishReason = 'STOP'): Reply => ({ status: 200, body: { candidates: [{ content: { parts: [{ text }] }, finishReason }] } });
const exito = () => responde(JSON.stringify(ANALISIS));
const saturado = (): Reply => ({ status: 503, body: { error: { code: 503, status: 'UNAVAILABLE', message: 'This model is currently experiencing high demand.' } } });

/** Arma el generador contra respuestas falsas y anota los pedidos y las esperas. */
function preparar(replies: Reply[], config: Partial<GenerarEstiloConfig> = {}) {
  const pedidos: { model: string; headers: Record<string, string>; body: { contents: { parts: { text: string }[] }[]; generationConfig: { responseSchema: object } } }[] = [];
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
  return { generar: createGenerarEstilo({ apiKey: CLAVE, fetchImpl, sleep, ...config }), pedidos, esperas };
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

describe('createGenerarEstilo', () => {
  it('con una sola llamada devuelve la ficha', async () => {
    const { generar, pedidos } = preparar([exito()]);
    const resultado = await generar(PERSONA);
    expect(resultado).toMatchObject({ tipo: 'ficha', ficha: { confianza: 'media', estilo: 'Minimal', cortes: ['regular', 'straight'] } });
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].model).toBe(GEMINI_MODEL);
    expect(pedidos[0].body.contents[0].parts[0].text).toContain('nombre: Persona de Prueba');
    expect(pedidos[0].body.generationConfig.responseSchema).toHaveProperty('propertyOrdering');
  });

  it('confianza baja: sin información, y no insiste', async () => {
    const { generar, pedidos } = preparar([responde(JSON.stringify({ ...ANALISIS, confianza: 'baja' }))]);
    expect(await generar(PERSONA)).toEqual({ tipo: 'sin-informacion' });
    expect(pedidos).toHaveLength(1);
  });

  it('un JSON cortado o que no alcanza es una respuesta inválida', async () => {
    expect(await preparar([responde('{"confianza":"alta","est')]).generar(PERSONA)).toEqual({ tipo: 'invalida' });
    expect(await preparar([responde('{"confianza":"alta"}')]).generar(PERSONA)).toEqual({ tipo: 'invalida' });
  });

  it.each([
    ['promptFeedback', { status: 200, body: { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } } }],
    ['finishReason sin texto', { status: 200, body: { candidates: [{ finishReason: 'SAFETY' }] } }],
    ['finishReason con el texto cortado', responde('{"confianza":"al', 'SPII')],
  ] as [string, Reply][])('un bloqueo de Gemini (%s) es "sin información"', async (_, reply) => {
    const { generar, pedidos } = preparar([reply]);
    expect(await generar(PERSONA)).toEqual({ tipo: 'sin-informacion' });
    expect(pedidos).toHaveLength(1);
  });

  it('reintenta ante un 503 y un corte de red', async () => {
    const { generar, pedidos, esperas } = preparar([saturado(), 'red', exito()]);
    expect((await generar(PERSONA)).tipo).toBe('ficha');
    expect(pedidos).toHaveLength(3);
    expect(esperas).toEqual([2_000, 5_000]);
  });

  it('si el principal sigue saturado, prueba el de respaldo', async () => {
    const { generar, pedidos } = preparar([saturado(), saturado(), exito()], { model: 'principal', fallbackModel: 'respaldo', retryDelaysMs: [10] });
    expect((await generar(PERSONA)).tipo).toBe('ficha');
    expect(pedidos.map((pedido) => pedido.model)).toEqual(['principal', 'principal', 'respaldo']);
  });

  it('si nadie responde, deja pasar el error de Gemini', async () => {
    const error = await preparar([], { fallbackModel: 'respaldo' }).generar(PERSONA).catch((e: unknown) => e);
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
      const generar = createGenerarEstilo({ apiKey: CLAVE, model: 'principal', fallbackModel: 'respaldo', fetchImpl: colgado });
      const error = generar(PERSONA).catch((e: unknown) => {
        fin = Date.now();
        return e;
      });
      await jest.advanceTimersByTimeAsync(TOPE_GENERAR_ESTILO_MS * 3);
      expect(await error).toBeInstanceOf(GeminiApiError);
      expect(fin - inicio).toBeLessThanOrEqual(TOPE_GENERAR_ESTILO_MS);
      expect(modelos).toEqual(['principal', 'principal', 'respaldo']);
    } finally {
      jest.useRealTimers();
    }
  });

  it('la clave va solo en el encabezado: ni en los logs ni en los errores, aunque Google la cite', async () => {
    const suspendida: Reply = { status: 403, body: { error: { code: 403, status: 'PERMISSION_DENIED', message: `Consumer 'api_key:${CLAVE}' has been suspended.` } } };
    const { generar, pedidos } = preparar([saturado(), suspendida], { apiKey: ` ${CLAVE}\n` });
    const error = (await generar(PERSONA).catch((e: unknown) => e)) as GeminiApiError;
    expect(error.status).toBe(403);
    expect(`${error.message}\n${error.stack}\n${JSON.stringify(error)}`).not.toContain(CLAVE);
    expect(pedidos[0].headers['x-goog-api-key']).toBe(CLAVE);

    await preparar([exito()]).generar(PERSONA);
    expect(logs()).toContain('[ficha de referente]');
    expect(logs()).not.toContain(CLAVE);
    expect(logs()).not.toContain(PERSONA.nombre);
  });
});
