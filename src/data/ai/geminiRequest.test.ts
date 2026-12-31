import { GARMENT_CATEGORIES, GARMENT_SUBTIPOS, MATERIALES, type GarmentCategory } from '../../domain/entities/Garment';
import { detectDetalleDePrenda, fetchGeminiAnalysis, type GeminiOptions } from './detectGarmentCategory';
import { GARMENT_MATERIAL_DEFINITIONS, GARMENT_SUBTIPO_DEFINITIONS } from './garmentDefinitions';

const OK = { status: 200, body: { candidates: [{ content: { parts: [{ text: '{}' }] } }] } };
const rejected = (message: string) => ({ status: 400, body: { error: { code: 400, status: 'INVALID_ARGUMENT', message } } });

const FOTO = { base64: 'AAAA', mimeType: 'image/jpeg' };

interface SentRequest {
  contents: { parts: { text?: string }[] }[];
  generationConfig: Record<string, unknown> & {
    responseSchema: { propertyOrdering: string[]; required: string[]; properties: Record<string, { enum?: string[] }> };
  };
}

/** Manda un análisis contra respuestas armadas y devuelve los pedidos que salieron. */
async function send(replies: { status: number; body: unknown }[], ask: (options: GeminiOptions) => Promise<unknown> = (options) => fetchGeminiAnalysis(FOTO, options)) {
  const requests: SentRequest[] = [];
  const fetchImpl = (async (_url: string, init: { body: string }) => {
    requests.push(JSON.parse(init.body));
    const { status, body } = replies.shift()!;
    return { ok: status === 200, status, headers: { get: () => null }, json: async () => body };
  }) as unknown as typeof fetch;
  const result = await ask({ apiKey: 'clave-de-prueba', fetchImpl }).catch((error: Error) => error);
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

  it('pide la tela y después el subtipo, al final y con una salida para lo que no se distingue', async () => {
    const [{ contents, generationConfig }] = (await send([OK])).requests;
    const { propertyOrdering, properties } = generationConfig.responseSchema;
    expect(propertyOrdering.slice(-2)).toEqual(['material', 'subtipo']);
    expect(properties.material.enum).toEqual([...MATERIALES, 'no_se_ve']);
    expect(properties.subtipo.enum).toEqual([...GARMENT_CATEGORIES.flatMap((category) => [...GARMENT_SUBTIPOS[category]]), 'no_se_ve']);
    const prompt = contents[0].parts[1].text;
    expect(prompt).toContain(GARMENT_MATERIAL_DEFINITIONS);
    for (const category of GARMENT_CATEGORIES) expect(prompt).toContain(`  Para "${category}":\n${GARMENT_SUBTIPO_DEFINITIONS[category]}`);
  });
});

describe('pedido de la tela y el subtipo', () => {
  let logSpy: jest.SpyInstance;
  beforeEach(() => {
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => logSpy.mockRestore());

  const pedir = (category: GarmentCategory) => send([OK], (options) => detectDetalleDePrenda(FOTO, category, options));

  it.each(GARMENT_CATEGORIES)('en "%s" pide solo esos dos datos, con los subtipos de esa categoría y nada de las otras', async (category) => {
    const { requests } = await pedir(category);
    expect(requests).toHaveLength(1);
    const { responseSchema, temperature } = requests[0].generationConfig;
    expect(temperature).toBe(0);
    expect(responseSchema.required).toEqual(['material', 'subtipo']);
    expect(responseSchema.propertyOrdering).toEqual(['material', 'subtipo']);
    expect(responseSchema.properties).toEqual({
      material: { type: 'STRING', enum: [...MATERIALES, 'no_se_ve'] },
      subtipo: { type: 'STRING', enum: [...GARMENT_SUBTIPOS[category], 'no_se_ve'] },
    });

    const [foto, { text: prompt }] = requests[0].contents[0].parts;
    expect(foto).toEqual({ inline_data: { mime_type: 'image/jpeg', data: 'AAAA' } });
    expect(prompt).toContain(`su categoría es "${category}"`);
    expect(prompt).toContain(GARMENT_MATERIAL_DEFINITIONS);
    for (const una of GARMENT_CATEGORIES) expect(prompt?.includes(GARMENT_SUBTIPO_DEFINITIONS[una])).toBe(una === category);
    expect(prompt).not.toMatch(/undefined|\[object|- (?:corte|estampado|formalidad|color_dominante):/);
  });

  it('una foto que Gemini no quiere mirar es una donde no se distingue nada; otro error sigue siendo un error', async () => {
    const pedirCon = async (reply: { status: number; body: unknown }) => (await send([reply], (options) => detectDetalleDePrenda(FOTO, 'top', options))).result;
    await expect(pedirCon({ status: 200, body: { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } } })).resolves.toEqual({});
    await expect(pedirCon({ status: 200, body: { candidates: [{ content: { parts: [{ text: 'no es JSON' }] } }] } })).resolves.toBeInstanceOf(Error);
    await expect(pedirCon(rejected('API key not valid'))).resolves.toBeInstanceOf(Error);
  });
});
