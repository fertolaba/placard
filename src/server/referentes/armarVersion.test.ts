import { GEMINI_MODEL, GeminiApiError } from '../../data/ai/geminiClient';
import { createArmarEstiloDeFotos, TOPE_ARMAR_VERSION_MS } from './armarVersion';
import type { MiniaturaLook } from './contract';
import type { GenerarEstiloConfig } from './generarEstilo';
import { PRIVACIDAD_EN_PROMPT } from './promptReferente';

const CLAVE = 'clave-secreta-de-prueba';
const fotosDePrueba = (cantidad: number): MiniaturaLook[] =>
  Array.from({ length: cantidad }, (_, index) => ({ mime: index === 1 ? 'image/png' : 'image/jpeg', base64: `foto${index}` }));
const FOTOS = fotosDePrueba(4);
const RESPUESTA = {
  revision: [1, 2, 3, 4].map((foto) => ({ foto, ropa: 'camisa blanca recta, pantalón negro' })),
  repetido: ['camisa', 'negro', 'todo liso'],
  estilo: 'Minimal',
  etiquetas: ['Minimal'],
  resumen: 'Prendas lisas y neutras de líneas limpias',
  claves: [
    { titulo: 'Todo liso', descripcion: 'Sin logos ni estampas.' },
    { titulo: 'Neutros', descripcion: 'Negro, blanco y gris.' },
    { titulo: 'Líneas rectas', descripcion: 'Pantalones rectos y camisas simples.' },
  ],
  paleta: ['Negro', 'Blanco'],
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
const exito = (cambios: object = {}) => responde(JSON.stringify({ ...RESPUESTA, ...cambios }));
const saturado = (): Reply => ({ status: 503, body: { error: { code: 503, status: 'UNAVAILABLE', message: 'This model is currently experiencing high demand.' } } });

interface PedidoGemini {
  model: string;
  headers: Record<string, string>;
  body: { contents: { parts: { text?: string; inline_data?: { mime_type: string; data: string } }[] }[]; generationConfig: { responseSchema: object; mediaResolution?: string } };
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
  return { armar: createArmarEstiloDeFotos({ apiKey: CLAVE, fetchImpl, sleep, ...config }), pedidos, esperas };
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

describe('createArmarEstiloDeFotos', () => {
  it('en una sola llamada manda exactamente las fotos recibidas, en su orden, y devuelve la ficha', async () => {
    const { armar, pedidos } = preparar([exito()]);
    expect(await armar(FOTOS)).toMatchObject({
      tipo: 'ficha',
      ficha: { estilo: 'Minimal', etiquetas: ['Minimal'], cortes: ['regular', 'straight'], formality: 'clasico', formalityRange: ['clasico', 'casual'], graphics: 'solo-liso' },
    });
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].model).toBe(GEMINI_MODEL);
    const { contents, generationConfig } = pedidos[0].body;
    expect(contents[0].parts.flatMap((parte) => parte.inline_data ?? [])).toEqual(FOTOS.map(({ mime, base64 }) => ({ mime_type: mime, data: base64 })));
    expect(generationConfig.responseSchema).toHaveProperty('properties.repetido');
    expect(generationConfig.mediaResolution).toBe('MEDIA_RESOLUTION_MEDIUM');
  });

  it('el pedido lleva la regla de privacidad y la de lo que se repite, y ningún nombre', async () => {
    const { armar, pedidos } = preparar([exito()]);
    await armar(FOTOS.map((foto) => ({ ...foto, titulo: 'Persona de Prueba en París', sitio: 'Revista Inventada' })));
    const texto = pedidos[0].body.contents[0].parts.map((parte) => parte.text ?? '').join('\n');
    expect(texto).toContain(PRIVACIDAD_EN_PROMPT);
    expect(texto).toContain('NO intentes reconocer a nadie');
    expect(texto).toContain('Manda lo que se repite en al menos dos fotos');
    expect(JSON.stringify(pedidos[0].body)).not.toMatch(/Persona de Prueba|Revista Inventada/);
  });

  it.each([
    [3, 'media'],
    [5, 'media'],
    [6, 'alta'],
  ])('la confianza la pone el código: con %i fotos es %s, diga lo que diga la IA', async (cantidad, confianza) => {
    const { armar } = preparar([exito({ confianza: 'baja' })]);
    expect(await armar(fotosDePrueba(cantidad))).toMatchObject({ tipo: 'ficha', ficha: { confianza } });
  });

  it.each([0, 2, 7])('con %i fotos no consulta', async (cantidad) => {
    const { armar, pedidos } = preparar([exito()]);
    expect(await armar(fotosDePrueba(cantidad))).toEqual({ tipo: 'invalida' });
    expect(pedidos).toHaveLength(0);
  });

  it.each([
    ['promptFeedback', { status: 200, body: { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } } }],
    ['finishReason sin texto', { status: 200, body: { candidates: [{ finishReason: 'SAFETY' }] } }],
    ['finishReason con el texto cortado', responde('{"revision":[', 'SPII')],
  ] as [string, Reply][])('un bloqueo de Gemini (%s) es una respuesta inválida, y no insiste', async (_, reply) => {
    const { armar, pedidos } = preparar([reply], { fallbackModel: 'respaldo' });
    expect(await armar(FOTOS)).toEqual({ tipo: 'invalida' });
    expect(pedidos).toHaveLength(1);
  });

  it.each([
    ['cortada', '{"revision":[{"foto":1,"ropa":"cam'],
    ['que no es un objeto', 'null'],
    ['que es una lista', '[]'],
    ['sin la ficha', JSON.stringify({ revision: RESPUESTA.revision, repetido: [] })],
    ['con pocas prendas', JSON.stringify({ ...RESPUESTA, prendas: RESPUESTA.prendas.slice(0, 3) })],
    ['sin nada de piernas', JSON.stringify({ ...RESPUESTA, prendas: RESPUESTA.prendas.map((prenda) => ({ ...prenda, categoria: 'arriba' })) })],
    ['con dos claves', JSON.stringify({ ...RESPUESTA, claves: RESPUESTA.claves.slice(1) })],
  ])('una respuesta %s es inválida, y no insiste', async (_, text) => {
    const { armar, pedidos } = preparar([responde(text)]);
    expect(await armar(FOTOS)).toEqual({ tipo: 'invalida' });
    expect(pedidos).toHaveLength(1);
  });

  it('sin las anotaciones de cada foto, la ficha sirve igual', async () => {
    const { armar } = preparar([exito({ revision: null, repetido: undefined })]);
    expect((await armar(FOTOS)).tipo).toBe('ficha');
  });

  it('reintenta ante un 503 y un corte de red', async () => {
    const { armar, pedidos, esperas } = preparar([saturado(), 'red', exito()]);
    expect((await armar(FOTOS)).tipo).toBe('ficha');
    expect(pedidos).toHaveLength(3);
    expect(esperas).toEqual([2_000, 5_000]);
  });

  it('si el principal sigue saturado prueba el de respaldo, y si nadie responde lanza el error', async () => {
    const config = { model: ' principal ', fallbackModel: 'respaldo\n', retryDelaysMs: [10] };
    const { armar, pedidos } = preparar([saturado(), saturado(), exito()], config);
    expect((await armar(FOTOS)).tipo).toBe('ficha');
    expect(pedidos.map((pedido) => pedido.model)).toEqual(['principal', 'principal', 'respaldo']);

    const error = await preparar([], config).armar(FOTOS).catch((e: unknown) => e);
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
      const armar = createArmarEstiloDeFotos({ apiKey: CLAVE, model: 'principal', fallbackModel: 'respaldo', fetchImpl: colgado });
      const error = armar(FOTOS).catch((e: unknown) => {
        fin = Date.now();
        return e;
      });
      await jest.advanceTimersByTimeAsync(TOPE_ARMAR_VERSION_MS * 3);
      expect(await error).toBeInstanceOf(GeminiApiError);
      expect(fin - inicio).toBeLessThanOrEqual(TOPE_ARMAR_VERSION_MS);
      expect(modelos).toEqual(['principal', 'principal', 'respaldo']);
    } finally {
      jest.useRealTimers();
    }
  });

  it('ni la clave, ni el prompt, ni las fotos, ni lo que vio salen en los logs o en los errores', async () => {
    const suspendida: Reply = { status: 403, body: { error: { code: 403, status: 'PERMISSION_DENIED', message: `Consumer 'api_key:${CLAVE}' has been suspended.` } } };
    const { armar, pedidos } = preparar([saturado(), suspendida], { apiKey: ` ${CLAVE}\n` });
    const error = (await armar(FOTOS).catch((e: unknown) => e)) as GeminiApiError;
    expect(error.status).toBe(403);
    expect(`${error.message}\n${error.stack}\n${JSON.stringify(error)}`).not.toContain(CLAVE);
    expect(pedidos[0].headers['x-goog-api-key']).toBe(CLAVE);

    await preparar([exito()]).armar(FOTOS);
    await preparar([responde('{"revision":')]).armar(FOTOS);
    expect(logs()).toContain('con 4 fotos: ficha');
    expect(logs()).toContain('con 4 fotos: invalida');
    for (const privado of [CLAVE, 'Reglas', 'foto0', 'camisa blanca', 'Prendas lisas']) expect(logs()).not.toContain(privado);
  });
});
