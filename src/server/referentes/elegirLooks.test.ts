import { GEMINI_MODEL, GeminiApiError } from '../../data/ai/geminiClient';
import { MAX_CANDIDATAS_LOOKS, type CandidataConMiniatura } from './contract';
import { createElegirLooksYFicha, TOPE_ELEGIR_LOOKS_MS } from './elegirLooks';
import type { GenerarEstiloConfig } from './generarEstilo';

const CLAVE = 'clave-secreta-de-prueba';
const PERSONA = { nombre: 'Persona de Prueba', alias: ['Otro Nombre'], instagram: 'personadeprueba' };
const CANDIDATAS: CandidataConMiniatura[] = Array.from({ length: 5 }, (_, index) => ({
  titulo: `Persona de Prueba en la calle ${index}`,
  sitio: 'Revista',
  miniatura: { mime: index === 3 ? 'image/png' : 'image/jpeg', base64: `foto${index}` },
}));
const nota = (foto: number, cambios: object = {}) => ({ foto, ropa: 'traje gris', encuadre: 'entero', sesion: foto, resultado: 'sirve', ...cambios });
const FICHA = {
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
/** La 2 y la 4 no pueden entrar: así lo elegido es lo único que queda. */
const SELECCION = { revision: [nota(1), nota(2, { resultado: 'grupo' }), nota(3), nota(4, { resultado: 'tapa' }), nota(5)], elegidas: [3, 1, 5], ficha: FICHA };

type Reply = { status: number; body: unknown } | 'red';
const responde = (text: string, finishReason = 'STOP'): Reply => ({ status: 200, body: { candidates: [{ content: { parts: [{ text }] }, finishReason }] } });
const exito = () => responde(JSON.stringify(SELECCION));
const saturado = (): Reply => ({ status: 503, body: { error: { code: 503, status: 'UNAVAILABLE', message: 'This model is currently experiencing high demand.' } } });

interface PedidoGemini {
  model: string;
  headers: Record<string, string>;
  body: { contents: { parts: { text?: string; inline_data?: { mime_type: string; data: string } }[] }[]; generationConfig: { responseSchema: object; mediaResolution?: string } };
}

/** Arma el selector contra respuestas falsas y anota los pedidos y las esperas. */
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
  return { elegir: createElegirLooksYFicha({ apiKey: CLAVE, fetchImpl, sleep, ...config }), pedidos, esperas };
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

describe('createElegirLooksYFicha', () => {
  it('en una sola llamada manda todas las fotos y devuelve las elegidas en orden, con la ficha', async () => {
    const { elegir, pedidos } = preparar([exito()]);
    const { elegidas, ficha } = await elegir(PERSONA, CANDIDATAS);
    expect(elegidas).toEqual([2, 0, 4]);
    expect(ficha).toMatchObject({ confianza: 'media', estilo: 'Minimal', cortes: ['regular', 'straight'], formality: 'clasico' });
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].model).toBe(GEMINI_MODEL);
    const { contents, generationConfig } = pedidos[0].body;
    expect(contents[0].parts.filter((parte) => parte.inline_data)).toHaveLength(CANDIDATAS.length);
    expect(contents[0].parts[0].text).toContain('nombre: Persona de Prueba');
    expect(generationConfig.responseSchema).toHaveProperty('properties.elegidas');
    expect(generationConfig.mediaResolution).toBe('MEDIA_RESOLUTION_LOW');
  });

  it('sin candidatas no consulta', async () => {
    const { elegir, pedidos } = preparar([]);
    expect(await elegir(PERSONA, [])).toEqual({ elegidas: [], ficha: null });
    expect(pedidos).toHaveLength(0);
  });

  it('ninguna sirve: sin looks ni ficha, sin insistir', async () => {
    const revision = SELECCION.revision.map((una) => ({ ...una, resultado: 'texto_o_collage' }));
    const { elegir, pedidos } = preparar([responde(JSON.stringify({ revision, elegidas: [], ficha: null }))]);
    expect(await elegir(PERSONA, CANDIDATAS)).toEqual({ elegidas: [], ficha: null });
    expect(pedidos).toHaveLength(1);
  });

  it('si eligió pocas completa con las que nombran a la persona y no con una anónima mala, y la ficha no las cuenta', async () => {
    const revision = [nota(1), nota(2), nota(3, { encuadre: 'recortado' }), nota(4, { resultado: 'otra_persona' }), nota(5, { resultado: 'mala_calidad' })];
    const conUnaSinNombre = CANDIDATAS.map((candidata, lugar) => (lugar === 4 ? { ...candidata, sinNombre: true as const } : candidata));
    const { elegir } = preparar([responde(JSON.stringify({ revision, elegidas: [1, 2], ficha: FICHA }))]);
    expect(await elegir(PERSONA, conUnaSinNombre)).toEqual({ elegidas: [0, 1, 2], ficha: null });
  });

  it('si la ficha no alcanza, los looks quedan igual', async () => {
    const { elegir } = preparar([responde(JSON.stringify({ ...SELECCION, ficha: { ...FICHA, prendas: [] } }))]);
    expect(await elegir(PERSONA, CANDIDATAS)).toEqual({ elegidas: [2, 0, 4], ficha: null });
  });

  it.each([
    ['promptFeedback', { status: 200, body: { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } } }],
    ['finishReason', { status: 200, body: { candidates: [{ finishReason: 'SAFETY' }] } }],
  ] as [string, Reply][])('un bloqueo de Gemini (%s) no deja los looks vacíos: van las primeras que nombran a la persona', async (_, reply) => {
    const candidatas = Array.from({ length: 10 }, (_v, lugar) => ({ ...CANDIDATAS[0], ...(lugar < 2 ? { sinNombre: true as const } : {}) }));
    const { elegir, pedidos } = preparar([reply]);
    expect(await elegir(PERSONA, candidatas)).toEqual({ elegidas: [2, 3, 4, 5, 6, 7], ficha: null });
    expect(pedidos).toHaveLength(1);
    // Si ninguna la nombra, van igual las primeras.
    const sinNombre = candidatas.map((candidata) => ({ ...candidata, sinNombre: true as const }));
    expect(await preparar([reply]).elegir(PERSONA, sinNombre)).toEqual({ elegidas: [0, 1, 2, 3, 4, 5], ficha: null });
  });

  it.each([
    ['cortada', '{"revision":[],"elegidas":[1,'],
    ['sin las elegidas', '{"revision":[],"ficha":null}'],
    ['sin la revisión', '{"elegidas":[1,2,3],"ficha":null}'],
    ['sin ninguna foto revisada', '{"revision":[],"elegidas":[],"ficha":null}'],
    ['con números que no existen', JSON.stringify({ ...SELECCION, elegidas: [40, 41] })],
  ])('una respuesta %s lanza un error: no es lo mismo que "ninguna sirve"', async (_, text) => {
    const error = await preparar([responde(text)]).elegir(PERSONA, CANDIDATAS).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GeminiApiError);
  });

  it('si el modelo no acepta la resolución, repite el pedido sin ella', async () => {
    const rechazo: Reply = { status: 400, body: { error: { code: 400, status: 'INVALID_ARGUMENT', message: 'Media resolution is not supported by this model.' } } };
    const { elegir, pedidos } = preparar([rechazo, exito()]);
    expect((await elegir(PERSONA, CANDIDATAS)).elegidas).toHaveLength(3);
    expect(pedidos).toHaveLength(2);
    expect(pedidos[1].body.generationConfig).not.toHaveProperty('mediaResolution');
  });

  it('reintenta ante un 503 y un corte de red', async () => {
    const { elegir, pedidos, esperas } = preparar([saturado(), 'red', exito()]);
    expect((await elegir(PERSONA, CANDIDATAS)).elegidas).toHaveLength(3);
    expect(pedidos).toHaveLength(3);
    expect(esperas).toEqual([2_000, 5_000]);
  });

  it('si el principal sigue saturado prueba el de respaldo, y si nadie responde lanza el error', async () => {
    const config = { model: 'principal', fallbackModel: 'respaldo', retryDelaysMs: [10] };
    const { elegir, pedidos } = preparar([saturado(), saturado(), exito()], config);
    expect((await elegir(PERSONA, CANDIDATAS)).elegidas).toHaveLength(3);
    expect(pedidos.map((pedido) => pedido.model)).toEqual(['principal', 'principal', 'respaldo']);

    const error = await preparar([], config).elegir(PERSONA, CANDIDATAS).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GeminiApiError);
    expect((error as GeminiApiError).saturated).toBe(true);
  });

  it('un modelo que se cuelga no pasa del tope total, y al de respaldo le queda tiempo', async () => {
    jest.useFakeTimers();
    try {
      const inicio = Date.now();
      const llamadas: { modelo: string; desde: number }[] = [];
      const colgado = ((url: string, init: { signal: AbortSignal }) => {
        llamadas.push({ modelo: url.includes('/respaldo:') ? 'respaldo' : 'principal', desde: Date.now() - inicio });
        return new Promise((_, reject) => {
          init.signal.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })));
        });
      }) as unknown as typeof fetch;
      let fin = 0;
      const elegir = createElegirLooksYFicha({ apiKey: CLAVE, model: 'principal', fallbackModel: 'respaldo', fetchImpl: colgado });
      const error = elegir(PERSONA, CANDIDATAS).catch((e: unknown) => {
        fin = Date.now();
        return e;
      });
      await jest.advanceTimersByTimeAsync(TOPE_ELEGIR_LOOKS_MS * 3);
      expect(await error).toBeInstanceOf(GeminiApiError);
      expect(fin - inicio).toBeLessThanOrEqual(TOPE_ELEGIR_LOOKS_MS);
      expect(llamadas.map(({ modelo }) => modelo)).toEqual(['principal', 'respaldo']);
      expect(TOPE_ELEGIR_LOOKS_MS - llamadas[1].desde).toBeGreaterThanOrEqual(9_000);
    } finally {
      jest.useRealTimers();
    }
  });

  it('ni la clave, ni el prompt, ni el nombre, ni los textos, ni la respuesta salen en los logs o en los errores', async () => {
    const suspendida: Reply = { status: 403, body: { error: { code: 403, status: 'PERMISSION_DENIED', message: `Consumer 'api_key:${CLAVE}' has been suspended.` } } };
    const { elegir, pedidos } = preparar([saturado(), suspendida], { apiKey: ` ${CLAVE}\n` });
    const error = (await elegir(PERSONA, CANDIDATAS).catch((e: unknown) => e)) as GeminiApiError;
    expect(`${error.message}\n${error.stack}\n${JSON.stringify(error)}`).not.toContain(CLAVE);
    expect(pedidos[0].headers['x-goog-api-key']).toBe(CLAVE);

    await preparar([exito()]).elegir(PERSONA, CANDIDATAS);
    await preparar([responde('{"revision":')]).elegir(PERSONA, CANDIDATAS).catch(() => undefined);
    expect(logs()).toContain('quedaron 3 de 5, con ficha');
    for (const privado of [CLAVE, 'Persona de Prueba', 'en la calle', 'traje gris', 'Reglas', 'foto0']) expect(logs()).not.toContain(privado);
  });

  it('la respuesta más larga, con todas las candidatas anotadas, no llega a 2.000 tokens', () => {
    const revision = Array.from({ length: MAX_CANDIDATAS_LOOKS }, (_, index) => nota(index + 1, { ropa: 'campera negra, jean', encuadre: 'recortado', resultado: 'texto_o_collage' }));
    const respuesta = JSON.stringify({ ...SELECCION, revision });
    expect(respuesta.length / 3).toBeLessThan(2_000); // unos 3 caracteres por token en un JSON en español
  });
});
