import { GARMENT_CATEGORIES, GARMENT_SUBTIPOS, MATERIALES, MAX_SECONDARY_COLORS, ZONAS_DE_COLOR, type GarmentCategory } from '../../domain/entities/Garment';
import { GARMENT_COLORS } from '../../domain/services/garmentColors';
import { detectDetalleDePrenda, detectGarmentCategory, detectPuntaDeCalzado, fetchGeminiAnalysis, type GeminiOptions } from './detectGarmentCategory';
import {
  GARMENT_GROSOR_DEFINITIONS,
  GARMENT_MATERIAL_DEFINITIONS,
  GARMENT_SIN_CUERPO_DEFINITIONS,
  GARMENT_SUBTIPO_DEFINITIONS,
  GARMENT_ZONA_DE_COLOR_DEFINITIONS,
} from './garmentDefinitions';

const answer = (text: string) => ({ status: 200, body: { candidates: [{ content: { parts: [{ text }] } }] } });
const OK = answer('{}');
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

  it('pide la tela y después el subtipo, detrás de todo lo que ya se preguntaba y con una salida para lo que no se distingue', async () => {
    const [{ contents, generationConfig }] = (await send([OK])).requests;
    const { propertyOrdering, properties } = generationConfig.responseSchema;
    expect(propertyOrdering.slice(-9, -6)).toEqual(['material', 'grosor', 'subtipo']);
    expect(properties.material.enum).toEqual([...MATERIALES, 'no_se_ve']);
    expect(properties.subtipo.enum).toEqual([...GARMENT_CATEGORIES.flatMap((category) => [...GARMENT_SUBTIPOS[category]]), 'no_se_ve']);
    const prompt = contents[0].parts[1].text;
    expect(prompt).toContain(GARMENT_MATERIAL_DEFINITIONS);
    for (const category of GARMENT_CATEGORIES) expect(prompt).toContain(`  Para "${category}":\n${GARMENT_SUBTIPO_DEFINITIONS[category]}`);
  });

  it('pide el grosor una sola vez, justo después de la tela', async () => {
    const [{ contents, generationConfig }] = (await send([OK])).requests;
    const { propertyOrdering, required, properties } = generationConfig.responseSchema;
    for (const campos of [propertyOrdering, required]) {
      expect(campos.filter((campo) => campo === 'grosor')).toHaveLength(1);
      expect(campos[campos.indexOf('material') + 1]).toBe('grosor');
    }
    expect(properties.grosor).toEqual({ type: 'STRING', enum: ['fina', 'media', 'gruesa', 'no_se_ve', 'no_aplica'] });
    const prompt = contents[0].parts[1].text!;
    expect(prompt.split('\n- grosor:')).toHaveLength(2);
    expect(prompt).toContain(GARMENT_GROSOR_DEFINITIONS);
    expect(prompt.indexOf('\n- grosor:')).toBeGreaterThan(prompt.indexOf('\n- material:'));
    expect(prompt.indexOf('\n- grosor:')).toBeLessThan(prompt.indexOf('\n- subtipo:'));
  });

  it('no le pide a la IA el clima de la ropa de arriba, y distingue la manga corta de la prenda sin mangas', async () => {
    const [{ contents, generationConfig }] = (await send([OK])).requests;
    expect(generationConfig.responseSchema.properties.manga.enum).toEqual(['larga', 'corta', 'sin_mangas', 'no_aplica']);
    const temporadas = contents[0].parts[1].text!.split('\n').find((linea) => linea.startsWith('- temporadas:'));
    expect(temporadas).toContain('Para "arriba" y "top", siempre [].');
    expect(temporadas).not.toMatch(/manga|abrigo/i);
  });
});

describe('pedido completo: zona de los colores y largo sin cuerpo', () => {
  const pedido = async () => {
    const [{ contents, generationConfig }] = (await send([OK])).requests;
    return { prompt: contents[0].parts[1].text, ...generationConfig.responseSchema };
  };

  it('pide cada color secundario con su zona', async () => {
    const { prompt, properties } = await pedido();
    expect(properties.colores_secundarios).toEqual({
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { color: { type: 'STRING', enum: GARMENT_COLORS.map(({ name }) => name) }, zona: { type: 'STRING', enum: [...ZONAS_DE_COLOR] } },
        required: ['color', 'zona'],
        propertyOrdering: ['color', 'zona'],
      },
      maxItems: MAX_SECONDARY_COLORS,
    });
    expect(prompt).toContain(GARMENT_ZONA_DE_COLOR_DEFINITIONS);
  });

  it('pide las medidas justo antes del corte, y con una salida para cuando no aplican', async () => {
    const { prompt, properties, propertyOrdering } = await pedido();
    const corte = propertyOrdering.indexOf('corte');
    expect(propertyOrdering.slice(corte - 3, corte)).toEqual(['presentacion', 'proporcion_torso', 'ruedo']);
    expect(properties.presentacion).toEqual({ type: 'STRING', enum: ['sin_cuerpo', 'puesta', 'no_aplica'] });
    expect(properties.proporcion_torso).toEqual({ type: 'NUMBER' });
    expect(properties.ruedo).toEqual({ type: 'STRING', enum: ['recto', 'no_recto', 'no_aplica'] });
    expect(prompt).toContain(GARMENT_SIN_CUERPO_DEFINITIONS);
    expect(prompt!.indexOf(GARMENT_SIN_CUERPO_DEFINITIONS)).toBeLessThan(prompt!.indexOf('\n- corte:'));
    expect(prompt).not.toMatch(/undefined|\[object/);
  });
});

describe('hacia dónde apunta un calzado', () => {
  let logSpy: jest.SpyInstance;
  beforeEach(() => {
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => logSpy.mockRestore());

  const CAMPOS = ['punta_x', 'talon_x', 'punta'];
  const IZQUIERDA = { punta_x: 90, talon_x: 880, punta: 'izquierda' };

  it('al cargar una prenda va en el mismo pedido, detrás de lo demás y con las medidas antes que el lado', async () => {
    const zapatilla = { esPrenda: true, tipo: 'Zapatillas', categoria: 'calzado', ...IZQUIERDA };
    const { requests, result } = await send([answer(JSON.stringify(zapatilla))], (options) => detectGarmentCategory(FOTO, options));
    expect(result).toMatchObject({ category: 'calzado', punta: 'izquierda' });

    expect(requests).toHaveLength(1);
    const { propertyOrdering, properties } = requests[0].generationConfig.responseSchema;
    expect(propertyOrdering.slice(-6, -3)).toEqual(CAMPOS);
    expect(properties.punta_x).toEqual({ type: 'INTEGER' });
    expect(properties.talon_x).toEqual({ type: 'INTEGER' });
    expect(properties.punta).toEqual({ type: 'STRING', enum: ['izquierda', 'derecha', 'no_se_sabe', 'no_aplica'] });
    const prompt = requests[0].contents[0].parts[1].text!;
    expect(prompt.indexOf('\n- punta_x, talon_x y punta:')).toBeGreaterThan(prompt.indexOf('\n- subtipo:'));
    expect(prompt).not.toMatch(/undefined|\[object/);
  });

  it('en un calzado ya cargado pide solo eso, explicado igual que al cargar', async () => {
    const { requests, result } = await send([answer(JSON.stringify(IZQUIERDA))], (options) => detectPuntaDeCalzado(FOTO, options));
    expect(result).toEqual({ punta: 'izquierda' });

    expect(requests).toHaveLength(1);
    const { responseSchema, temperature } = requests[0].generationConfig;
    expect(temperature).toBe(0);
    expect(responseSchema.required).toEqual(CAMPOS);
    expect(responseSchema.propertyOrdering).toEqual(CAMPOS);
    expect(responseSchema.properties).toEqual({
      punta_x: { type: 'INTEGER' },
      talon_x: { type: 'INTEGER' },
      punta: { type: 'STRING', enum: ['izquierda', 'derecha', 'no_se_sabe'] },
    });

    const [foto, { text: prompt }] = requests[0].contents[0].parts;
    expect(foto).toEqual({ inline_data: { mime_type: 'image/jpeg', data: 'AAAA' } });
    const explicacion = prompt!.slice(prompt!.indexOf('\n') + 1);
    expect(explicacion).toMatch(/^ {2}- punta_x y talon_x: /);
    expect((await send([OK])).requests[0].contents[0].parts[1].text).toContain(`${explicacion}\n- marca, linea y modelo_seguro:`);
    expect(prompt).not.toMatch(/undefined|\[object|no_aplica|- (?:material|subtipo|corte|color_dominante|marca):/);
  });

  it('una foto que Gemini no quiere mirar es una donde no se sabe; otro error sigue siendo un error', async () => {
    const pedirCon = async (reply: { status: number; body: unknown }) => (await send([reply], (options) => detectPuntaDeCalzado(FOTO, options))).result;
    await expect(pedirCon({ status: 200, body: { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } } })).resolves.toEqual({ punta: null });
    await expect(pedirCon({ status: 200, body: { candidates: [{ finishReason: 'SAFETY' }] } })).resolves.toEqual({ punta: null });
    await expect(pedirCon(OK)).resolves.toEqual({ punta: null });
    await expect(pedirCon(answer('no es JSON'))).resolves.toBeInstanceOf(Error);
    await expect(pedirCon(rejected('API key not valid'))).resolves.toBeInstanceOf(Error);
  });
});

describe('modelo de un calzado', () => {
  let logSpy: jest.SpyInstance;
  beforeEach(() => {
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => logSpy.mockRestore());

  const CAMPOS = ['marca', 'linea', 'modelo_seguro'];

  it('va en la misma consulta y último, y primero lo dice y después si está segura', async () => {
    const respuesta = { esPrenda: true, tipo: 'Zapatillas', categoria: 'calzado', marca: 'Nike', linea: 'SB Dunk Low', modelo_seguro: true };
    const { requests, result } = await send([answer(JSON.stringify(respuesta))], (options) => detectGarmentCategory(FOTO, options));
    expect(result).toMatchObject({ type: 'Zapatillas', modelo: 'Nike SB Dunk Low' });

    expect(requests).toHaveLength(1);
    const { propertyOrdering, properties } = requests[0].generationConfig.responseSchema;
    expect(propertyOrdering.slice(-3)).toEqual(CAMPOS);
    expect(CAMPOS.map((campo) => properties[campo])).toEqual([{ type: 'STRING' }, { type: 'STRING' }, { type: 'BOOLEAN' }]);
    const prompt = requests[0].contents[0].parts[1].text!;
    expect(prompt.indexOf('\n- marca, linea y modelo_seguro:')).toBeGreaterThan(prompt.indexOf('\n- punta_x, talon_x y punta:'));
    expect(prompt).not.toMatch(/undefined|\[object/);
  });

  it('los pedidos chicos no lo preguntan', async () => {
    const chicos = [
      await send([OK], (options) => detectDetalleDePrenda(FOTO, 'calzado', ['Rojo'], options)),
      await send([OK], (options) => detectPuntaDeCalzado(FOTO, options)),
    ];
    for (const { requests } of chicos) {
      expect(requests).toHaveLength(1);
      expect(Object.keys(requests[0].generationConfig.responseSchema.properties)).not.toEqual(expect.arrayContaining([expect.stringMatching(/marca|linea|modelo/)]));
      expect(requests[0].contents[0].parts[1].text).not.toMatch(/modelo_seguro|linea:/);
    }
  });
});

describe('pedido de la tela y el subtipo', () => {
  let logSpy: jest.SpyInstance;
  beforeEach(() => {
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => logSpy.mockRestore());

  const pedir = (category: GarmentCategory) => send([OK], (options) => detectDetalleDePrenda(FOTO, category, [], options));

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
    expect(prompt).not.toMatch(/undefined|\[object|- (?:grosor|corte|estampado|formalidad|color_dominante|zonas):/);
    expect(prompt!.endsWith(GARMENT_SUBTIPO_DEFINITIONS[category])).toBe(true); // sin colores no se agrega nada
  });

  it('con colores sin zona la pregunta en el mismo pedido, y solo por esos', async () => {
    const respuesta = { material: 'algodon', subtipo: 'remera', zonas: [{ color: 'Rojo', zona: 'detalle' }, { color: 'Azul marino', zona: 'no_se_ve' }, { color: 'Verde', zona: 'grande' }] };
    const { requests, result } = await send([answer(JSON.stringify(respuesta))], (options) =>
      detectDetalleDePrenda(FOTO, 'arriba', ['Rojo', 'Azul marino', 'Rojo', ''], options),
    );
    expect(result).toEqual({ material: 'algodon', subtipo: 'remera', zonas: new Map([['Rojo', 'detalle']]) });

    expect(requests).toHaveLength(1);
    const { responseSchema } = requests[0].generationConfig;
    expect(responseSchema.required).toEqual(['material', 'subtipo', 'zonas']);
    expect(responseSchema.propertyOrdering).toEqual(['material', 'subtipo', 'zonas']);
    expect(responseSchema.properties.zonas).toEqual({
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { color: { type: 'STRING', enum: ['Rojo', 'Azul marino'] }, zona: { type: 'STRING', enum: [...ZONAS_DE_COLOR, 'no_se_ve'] } },
        required: ['color', 'zona'],
        propertyOrdering: ['color', 'zona'],
      },
      maxItems: 2,
    });
    const prompt = requests[0].contents[0].parts[1].text;
    expect(prompt).toContain('estos colores: "Rojo", "Azul marino".');
    expect(prompt).toContain(GARMENT_ZONA_DE_COLOR_DEFINITIONS);
    expect(prompt).not.toMatch(/undefined|\[object/);
  });

  it('si no distingue ninguna zona, o no las devuelve, quedan los otros datos', async () => {
    const pedirZona = async (zonas: unknown) =>
      (await send([answer(JSON.stringify({ material: 'lona', subtipo: 'no_se_ve', zonas }))], (options) => detectDetalleDePrenda(FOTO, 'calzado', ['Rojo'], options))).result;
    for (const zonas of [undefined, null, 'grande', [{ color: 'Rojo', zona: 'no_se_ve' }]]) expect(await pedirZona(zonas)).toEqual({ material: 'lona' });
  });

  it('una foto que Gemini no quiere mirar es una donde no se distingue nada; otro error sigue siendo un error', async () => {
    const pedirCon = async (reply: { status: number; body: unknown }) => (await send([reply], (options) => detectDetalleDePrenda(FOTO, 'top', ['Rojo'], options))).result;
    await expect(pedirCon({ status: 200, body: { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } } })).resolves.toEqual({});
    await expect(pedirCon({ status: 200, body: { candidates: [{ content: { parts: [{ text: 'no es JSON' }] } }] } })).resolves.toBeInstanceOf(Error);
    await expect(pedirCon(rejected('API key not valid'))).resolves.toBeInstanceOf(Error);
  });
});
