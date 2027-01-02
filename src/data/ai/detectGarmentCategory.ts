import { FORMALIDADES } from '../../domain/entities/Formality';
import {
  ALL_GARMENT_CUTS,
  CALZADO_TIPOS,
  ESTAMPADOS,
  GARMENT_CATEGORIES,
  GARMENT_SUBTIPOS,
  MATERIALES,
  MAX_SECONDARY_COLORS,
  ZONAS_DE_COLOR,
  type GarmentCategory,
} from '../../domain/entities/Garment';
import { GROSORES } from '../../domain/services/climaPorTela';
import { GARMENT_COLORS } from '../../domain/services/garmentColors';
import type { DetalleVisto, GarmentTypeDetection } from '../../domain/services/CategoryDetector';
import { parseDetalleDePrenda, parseGarmentAnalysis, parsePunta, parseZonasDeColor } from '../../domain/services/garmentAnalysis';
import type { Punta } from '../../domain/services/orientacion';
import {
  GARMENT_ACCESORIO_DEFINITION,
  GARMENT_CALZADO_TIPO_DEFINITIONS,
  GARMENT_CATEGORY_DEFINITIONS,
  GARMENT_COLOR_NAMES_LIST,
  GARMENT_CUT_DEFINITIONS,
  GARMENT_ESTAMPADO_DEFINITIONS,
  GARMENT_FORMALITY_DEFINITIONS,
  GARMENT_GROSOR_DEFINITIONS,
  GARMENT_MATERIAL_DEFINITIONS,
  GARMENT_SIN_CUERPO_DEFINITIONS,
  GARMENT_SUBTIPO_DEFINITIONS,
  GARMENT_ZONA_DE_COLOR_DEFINITIONS,
} from './garmentDefinitions';
import { askGemini, fetchGeminiText, GEMINI_MODEL, GeminiApiError, type GeminiOptions, type GeminiRequest } from './geminiClient';

export { GEMINI_MODEL, GeminiApiError, MAX_RETRY_DELAY_MS, RETRY_DELAYS_MS, type GeminiOptions } from './geminiClient';

/** La foto en base64 (sin el prefijo "data:…;base64,") y su formato. */
export interface GeminiImage {
  base64: string;
  mimeType: string;
}

const LOG = '[detección de prenda]';

const MATERIAL_EN_PROMPT = `- material: de qué tela es. Elegí uno de estos valores exactos.
${GARMENT_MATERIAL_DEFINITIONS}`;

/** Primero las medidas y después el lado: los modelos confunden izquierda y derecha, y parsePunta compara las dos cosas. */
const PUNTA_EN_PROMPT = `  - punta_x y talon_x: en qué lugar del ancho de la foto está cada extremo, de 0 (borde izquierdo de la foto) a 1000 (borde derecho), como lo ve quien mira la foto. No importa si es el pie izquierdo o el derecho. punta_x es la punta, donde van los dedos; talon_x es el talón, el extremo de atrás, del lado por donde entra el pie. Medí los dos en el mismo calzado, el que se vea más entero, y poné lo que da, antes de pensar en el lado. Si uno de los dos extremos no se ve, 0 y 0.
  - punta: "izquierda" si la punta quedó claramente más cerca del borde izquierdo de la foto que el talón; "derecha" si quedó claramente más cerca del borde derecho. Si se ve el par y los dos apuntan al mismo lado, ese lado.
  - punta es "no_se_sabe" si está de frente, de atrás, visto de arriba con las puntas hacia arriba o hacia abajo, si cada uno del par apunta para un lado distinto, o si dudás. Es mejor "no_se_sabe" que un lado equivocado.`;

/** La marca se reconoce fácil y la línea no: con el logo solo, un modelo chico elige la más famosa de esa marca. */
const MODELO_EN_PROMPT = `  - marca: como se escribe ("Nike", "Asics", "New Balance", "Dr. Martens"). Si no la reconocés, "".
  - linea: el modelo de esa marca, sin repetirla. Ejemplos: marca "Nike" y linea "SB Dunk Low"; "Asics" y "Gel-1130"; "Converse" y "Chuck 70"; "Jordan" y "Air Jordan 1 High". Solo la línea: sin colores, ediciones, colaboraciones ni apodos ("Rodeo", "Panda", "Travis Scott"). Si reconocés la marca pero no la línea, "".
  - modelo_seguro: true solo si en la foto se lee el nombre de esa línea, se ve su logo o tiene una forma inconfundible, que no puede ser de otra. Que se vea el logo de la marca no alcanza para saber la línea. Si dudás entre dos líneas, si se ve poco o si podría ser una imitación, false. Es mejor false que un modelo equivocado.
  - Esto no cambia ninguna de las otras respuestas: el tipo sigue siendo "Zapatillas", "Botas" o lo que sea, sin la marca ni el modelo.`;

const PROMPT = `Mirá la foto y decí qué prenda es. Usá nombres comunes en Argentina (Remera, Musculosa, Camisa, Chomba, Buzo, Sweater, Campera, Abrigo, Top, Crop top, Corset, Body, Jean, Pantalón, Jogger, Short, Bermuda, Pollera, Minifalda, Calza, Zapatillas, Botas, Sandalias, Ojotas, Zapatos, Gorra, Piluso, Gorro, Lentes, Medias, Bolso, Riñonera, Mochila). Si es ropa deportiva o técnica (una campera tipo Nike Tech o de nylon deportivo, un buzo de entrenamiento, un conjunto deportivo), decilo en el tipo: "Campera deportiva", "Buzo deportivo".
- categoria: elegí uno de estos valores exactos.
${GARMENT_CATEGORY_DEFINITIONS}
${GARMENT_ACCESORIO_DEFINITION}
- esPrenda: false si la foto no muestra una sola prenda de esas categorías (por ejemplo un vestido, un cinturón, o algo que no es ropa).
- manga: "larga", "corta" o "sin_mangas" (sin mangas o de tiras) para "arriba" y "top"; "no_aplica" para "abajo", "pollera", "calzado" y "accesorio".
- temporadas: en qué épocas se usa. Para "arriba" y "top", siempre []. Para el resto, según el tipo de prenda. Botas: ["invierno"]. Sandalias y ojotas: ["verano"]. Prendas que sirven todo el año (por ejemplo, zapatillas) y accesorios: las tres.
- Ropa de abajo: pantalones largos y jeans (también joggers y calzas largas): ["entretiempo", "invierno"]. Shorts y bermudas: ["verano"].
- Polleras: mini o de tela liviana: ["verano"]. Midi o larga de tela liviana: ["verano", "entretiempo"]. De tela gruesa (lana, cuero, corderoy): ["entretiempo", "invierno"].
- presentacion, proporcion_torso y ruedo: solo para "arriba" y "top"; para "abajo", "pollera", "calzado" y "accesorio", "no_aplica", 0 y "no_aplica". Medí antes de pensar en el corte.
${GARMENT_SIN_CUERPO_DEFINITIONS}
- corte: mirá la silueta de la prenda (qué tan pegada va al cuerpo, el ancho y el largo) y elegí uno de estos valores exactos.
${GARMENT_CUT_DEFINITIONS}
  - Accesorio: "no_aplica".
- calzado_tipo: solo para calzado; para "arriba", "top", "abajo", "pollera" y "accesorio" devolvé "no_aplica". Elegí por el perfil de la suela y la altura de la caña; si dudás entre "baja" y "gruesa", mirá el grosor de la suela.
${GARMENT_CALZADO_TIPO_DEFINITIONS}
  - Mocasines y zapatos de vestir: "baja" (y es_clasica true).
- color_dominante: el color que ocupa más superficie de la prenda (no del fondo ni de la piel). Elegí el nombre más parecido de esta lista, escrito exactamente igual: ${GARMENT_COLOR_NAMES_LIST}.
- colores_secundarios: los otros colores que se ven a simple vista (mangas, paneles, rayas, estampa, letras, logo, escudo, cuello, puños, costuras contrastantes, suela de un calzado), de más a menos visible, como mucho ${MAX_SECONDARY_COLORS}. En color, los mismos nombres exactos de la lista. No repitas el dominante ni pongas sombras o pliegues del mismo color. Si la prenda es lisa, devolvé []. En zona, cuánto ocupa ese color. Elegí uno de estos valores exactos.
${GARMENT_ZONA_DE_COLOR_DEFINITIONS}
- es_deportiva: true SOLO para camisetas de fútbol con mangas (de un club, de una selección o retro: suelen tener escudo, sponsor o número), shorts de fútbol y botines. false para todo lo demás: musculosas y cualquier prenda sin mangas, camisetas de otros deportes (básquet/NBA, NFL, hockey, rugby, béisbol), ropa de entrenamiento o gimnasio y ropa urbana cómoda (una remera lisa, un buzo, un jogger, unas zapatillas urbanas). Ejemplos: musculosa de la NBA → false; camiseta de Boca → true; camiseta de manga corta de River → true.
- es_clasica: true para camisas, chombas o polos, sweaters o cardigans finos y lisos, blazers, pantalones de vestir o sastreros (incluidos los de pinzas y los chinos), polleras lápiz o tableadas de tela fina, mocasines y zapatos de vestir. false para remeras (lisas o estampadas), buzos y hoodies, camperas deportivas o técnicas, joggers, jeans, shorts, cualquier prenda oversize o baggy, zapatillas, botas urbanas y ropa deportiva. Si no es claramente clásica, false.
- estampado: cuánto texto, logo o dibujo tiene la prenda a la vista.
${GARMENT_ESTAMPADO_DEFINITIONS}
- formalidad: elegí uno de estos valores exactos.
${GARMENT_FORMALITY_DEFINITIONS}
${MATERIAL_EN_PROMPT}
- grosor: qué tan gruesa se ve esa tela. Solo para "arriba" y "top"; para "abajo", "pollera", "calzado" y "accesorio", "no_aplica". Elegí uno de estos valores exactos.
${GARMENT_GROSOR_DEFINITIONS}
- subtipo: qué prenda es exactamente. Elegí uno de los valores exactos de su categoría. Si no se distingue o no le va ninguno, "no_se_ve".
${GARMENT_CATEGORIES.map((category) => `  Para "${category}":\n${GARMENT_SUBTIPO_DEFINITIONS[category]}`).join('\n')}
- punta_x, talon_x y punta: hacia qué lado de la foto apunta el calzado. Solo para calzado; para "arriba", "top", "abajo", "pollera" y "accesorio", 0, 0 y "no_aplica".
${PUNTA_EN_PROMPT}
- marca, linea y modelo_seguro: qué modelo de calzado es. Solo para calzado; para "arriba", "top", "abajo", "pollera" y "accesorio", "", "" y false.
${MODELO_EN_PROMPT}`;

/** Un color con su zona: cada pedido dice qué colores y qué salidas acepta. */
const zonaSchema = (colores: readonly string[], zonas: readonly string[]) => ({
  type: 'OBJECT',
  properties: { color: { type: 'STRING', enum: [...colores] }, zona: { type: 'STRING', enum: [...zonas] } },
  required: ['color', 'zona'],
  propertyOrdering: ['color', 'zona'],
});

/** Hacia dónde apunta un calzado, para los dos pedidos. Los campos van en este orden: primero se mide. */
const PUNTA_PROPERTIES = {
  punta_x: { type: 'INTEGER' },
  talon_x: { type: 'INTEGER' },
  punta: { type: 'STRING', enum: ['izquierda', 'derecha', 'no_se_sabe'] },
};
const PUNTA_CAMPOS = Object.keys(PUNTA_PROPERTIES);

/** Qué modelo de calzado es, solo en el pedido completo. Primero lo dice y después, con eso escrito, si está seguro. */
const MODELO_PROPERTIES = { marca: { type: 'STRING' }, linea: { type: 'STRING' }, modelo_seguro: { type: 'BOOLEAN' } };
const MODELO_CAMPOS = Object.keys(MODELO_PROPERTIES);

/** Esquema de la respuesta: Gemini devuelve un JSON que lo cumple. */
const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    esPrenda: { type: 'BOOLEAN' },
    tipo: { type: 'STRING' },
    categoria: { type: 'STRING', enum: [...GARMENT_CATEGORIES] },
    manga: { type: 'STRING', enum: ['larga', 'corta', 'sin_mangas', 'no_aplica'] },
    // En "arriba" y "top" viene vacía: el clima lo decide climaPorTela con la tela, el grosor y la manga.
    temporadas: { type: 'ARRAY', items: { type: 'STRING', enum: ['verano', 'entretiempo', 'invierno'] } },
    // Solo para "arriba" y "top" sin cuerpo: con eso, parseGarmentAnalysis decide si es "cropped".
    presentacion: { type: 'STRING', enum: ['sin_cuerpo', 'puesta', 'no_aplica'] },
    proporcion_torso: { type: 'NUMBER' },
    ruedo: { type: 'STRING', enum: ['recto', 'no_recto', 'no_aplica'] },
    // El esquema no puede atar el corte a la categoría: eso lo revisa parseGarmentAnalysis.
    corte: { type: 'STRING', enum: [...ALL_GARMENT_CUTS, 'no_aplica'] },
    // Tampoco puede atarlo a "calzado": parseGarmentAnalysis lo descarta en las demás categorías.
    calzado_tipo: { type: 'STRING', enum: [...CALZADO_TIPOS, 'no_aplica'] },
    es_deportiva: { type: 'BOOLEAN' },
    es_clasica: { type: 'BOOLEAN' },
    estampado: { type: 'STRING', enum: [...ESTAMPADOS] },
    formalidad: { type: 'STRING', enum: [...FORMALIDADES] },
    material: { type: 'STRING', enum: [...MATERIALES, 'no_se_ve'] },
    // Solo para "arriba" y "top": en lo demás, parseGarmentAnalysis lo descarta.
    grosor: { type: 'STRING', enum: [...GROSORES, 'no_se_ve', 'no_aplica'] },
    // Igual que el corte: que sea de la categoría lo revisa parseGarmentAnalysis.
    subtipo: { type: 'STRING', enum: [...Object.values(GARMENT_SUBTIPOS).flat(), 'no_se_ve'] },
    color_dominante: { type: 'STRING', enum: GARMENT_COLORS.map((color) => color.name) },
    colores_secundarios: {
      type: 'ARRAY',
      items: zonaSchema(
        GARMENT_COLORS.map((color) => color.name),
        ZONAS_DE_COLOR,
      ),
      maxItems: MAX_SECONDARY_COLORS,
    },
    // Que solo valga en "calzado" lo revisa parseGarmentAnalysis.
    ...PUNTA_PROPERTIES,
    punta: { type: 'STRING', enum: [...PUNTA_PROPERTIES.punta.enum, 'no_aplica'] },
    ...MODELO_PROPERTIES, // lo mismo: parseGarmentAnalysis
  },
  required: ['esPrenda', 'tipo', 'categoria', 'manga', 'temporadas', 'presentacion', 'proporcion_torso', 'ruedo', 'corte', 'calzado_tipo', 'es_deportiva', 'es_clasica', 'estampado', 'formalidad', 'color_dominante', 'colores_secundarios', 'material', 'grosor', 'subtipo', ...PUNTA_CAMPOS, ...MODELO_CAMPOS],
  // El mismo orden que el PROMPT. Las medidas van antes que el corte, para que no las acomode a uno que ya eligió. Los colores van
  // antes que el estampado: en un calzado, el estampado depende de ellos. La tela va antes que el subtipo: de ella depende que una
  // campera sea de cuero. El grosor va justo después de la tela, porque en una técnica solo es gruesa la acolchada. Hacia dónde apunta
  // y qué modelo de calzado es van últimos, también en el PROMPT: la IA responde en orden, así que esas respuestas no influyen en las
  // demás.
  propertyOrdering: [
    'esPrenda',
    'tipo',
    'categoria',
    'manga',
    'temporadas',
    'presentacion',
    'proporcion_torso',
    'ruedo',
    'corte',
    'calzado_tipo',
    'color_dominante',
    'colores_secundarios',
    'es_deportiva',
    'es_clasica',
    'estampado',
    'formalidad',
    'material',
    'grosor',
    'subtipo',
    ...PUNTA_CAMPOS,
    ...MODELO_CAMPOS,
  ],
};

const imageRequest = (image: GeminiImage, prompt: string, responseSchema: object): GeminiRequest => ({
  parts: [{ inline_data: { mime_type: image.mimeType, data: image.base64.replace(/^data:[^;]+;base64,/, '') } }, { text: prompt }],
  responseSchema,
});

const garmentRequest = (image: GeminiImage): GeminiRequest => imageRequest(image, PROMPT, RESPONSE_SCHEMA);

/** Solo si hay colores por preguntar. */
const zonasEnPrompt = (colores: readonly string[]) => `
- zonas: ya se sabe que la prenda tiene además estos colores: ${colores.map((color) => `"${color}"`).join(', ')}. Decí cuánto ocupa cada uno, una sola vez y con el nombre escrito exactamente igual. Si un color no se distingue en la prenda, "no_se_ve".
${GARMENT_ZONA_DE_COLOR_DEFINITIONS}`;

/**
 * El pedido chico para una prenda que ya está cargada: la categoría no se discute, así que solo van los subtipos de esa. La zona se
 * pregunta en el mismo pedido, y solo de los colores que no la tienen.
 */
const detalleRequest = (image: GeminiImage, category: GarmentCategory, colores: readonly string[]): GeminiRequest =>
  imageRequest(
    image,
    `Mirá la foto de esta prenda y decí de qué tela es y qué prenda es exactamente. Ya se sabe que su categoría es "${category}".
${MATERIAL_EN_PROMPT}
- subtipo: qué prenda es exactamente. Elegí uno de estos valores exactos. Si no se distingue o no le va ninguno, "no_se_ve".
${GARMENT_SUBTIPO_DEFINITIONS[category]}${colores.length > 0 ? zonasEnPrompt(colores) : ''}`,
    {
      type: 'OBJECT',
      properties: {
        material: { type: 'STRING', enum: [...MATERIALES, 'no_se_ve'] },
        subtipo: { type: 'STRING', enum: [...GARMENT_SUBTIPOS[category], 'no_se_ve'] },
        ...(colores.length > 0 ? { zonas: { type: 'ARRAY', items: zonaSchema(colores, [...ZONAS_DE_COLOR, 'no_se_ve']), maxItems: colores.length } } : {}),
      },
      required: ['material', 'subtipo', ...(colores.length > 0 ? ['zonas'] : [])],
      propertyOrdering: ['material', 'subtipo', ...(colores.length > 0 ? ['zonas'] : [])],
    },
  );

/** El pedido chico para un calzado que ya está cargado: solo hacia dónde apunta. */
const puntaRequest = (image: GeminiImage): GeminiRequest =>
  imageRequest(image, `Mirá la foto de este calzado y decí hacia qué lado de la foto apunta.\n${PUNTA_EN_PROMPT}`, {
    type: 'OBJECT',
    properties: PUNTA_PROPERTIES,
    required: PUNTA_CAMPOS,
    propertyOrdering: PUNTA_CAMPOS,
  });

const withGarmentLog = (options: GeminiOptions): GeminiOptions => ({ logLabel: LOG, ...options });

/** Manda la foto a Gemini una vez y devuelve el texto JSON que respondió el modelo. */
export function fetchGeminiAnalysis(image: GeminiImage, options: GeminiOptions): Promise<string> {
  return fetchGeminiText(garmentRequest(image), withGarmentLog(options));
}

/** Lo mismo, con reintentos y el modelo alternativo. Devuelve el JSON que respondió, todavía sin revisar. */
async function askForJson(request: GeminiRequest, options: GeminiOptions): Promise<unknown> {
  const { text, model } = await askGemini(request, withGarmentLog(options));
  const primary = options.model || GEMINI_MODEL;
  if (__DEV__) console.log(`${LOG} respondió el modelo ${model}${model === primary ? '' : ' (alternativo)'}`);
  if (__DEV__) console.log('[detección de prenda] resultado de la IA:', text);
  try {
    return JSON.parse(text);
  } catch {
    throw new GeminiApiError(0, 'Gemini devolvió un JSON inválido.');
  }
}

/**
 * Mira solo la tela, el subtipo y la zona de esos colores (por nombre) en una prenda ya cargada con esa categoría, todo en un pedido.
 * Lo que no se distingue no viene. Una foto que Gemini no quiere mirar es igual que una donde no se distingue nada: como falla, se la
 * volvería a mandar siempre.
 */
export async function detectDetalleDePrenda(
  image: GeminiImage,
  category: GarmentCategory,
  colores: readonly string[],
  options: GeminiOptions,
): Promise<DetalleVisto> {
  const preguntados = [...new Set(colores)].filter((color) => color.trim() !== ''); // Gemini rechaza un enum con repetidos o vacíos
  try {
    const json = await askForJson(detalleRequest(image, category, preguntados), options);
    const zonas = parseZonasDeColor(json, preguntados);
    return { ...parseDetalleDePrenda(json, category), ...(zonas.size > 0 ? { zonas } : {}) };
  } catch (error) {
    if (error instanceof GeminiApiError && error.blockReason) return {};
    throw error;
  }
}

/** Mira solo hacia dónde apunta un calzado ya cargado. Una foto que Gemini no quiere mirar es una donde no se sabe, como en detectDetalleDePrenda. */
export async function detectPuntaDeCalzado(image: GeminiImage, options: GeminiOptions): Promise<{ punta: Punta | null }> {
  try {
    return { punta: parsePunta(await askForJson(puntaRequest(image), options)) };
  } catch (error) {
    if (error instanceof GeminiApiError && error.blockReason) return { punta: null };
    throw error;
  }
}

/** Servicio principal: manda la foto a Gemini y devuelve la prenda, su categoría y en qué épocas se usa. */
export async function detectGarmentCategory(image: GeminiImage, options: GeminiOptions): Promise<GarmentTypeDetection | null> {
  const detection = parseGarmentAnalysis(await askForJson(garmentRequest(image), options));
  if (__DEV__) {
    console.log(
      '[detección de prenda] categoría asignada:',
      detection ? `${detection.type} → ${detection.category} · manga ${detection.sleeve ?? 'no aplica'} · épocas ${detection.seasons?.join(', ') ?? 'sin deducir'} · corte ${detection.cut ?? 'sin deducir'}${detection.croppedEnDuda ? ' (¿cropped?)' : ''}${detection.calzadoTipo ? ` · calzado ${detection.calzadoTipo}` : ''}${detection.category === 'calzado' ? ` · punta ${detection.punta ?? 'sin saber'} · modelo ${detection.modelo ?? 'sin seguridad'}` : ''}${detection.sporty ? ' · deportiva' : ''}${detection.classic ? ' · clásica' : ''}${detection.estampado ? ` · estampado ${detection.estampado}` : ''}${detection.formalidad ? ` · ${detection.formalidad}` : ''} · tela ${detection.material ?? 'sin distinguir'}${detection.grosor ? ` ${detection.grosor}` : ''} · subtipo ${detection.subtipo ?? 'sin distinguir'} · color ${detection.dominantColor?.name ?? 'sin deducir'}${detection.secondaryColors.length > 0 ? ` + ${detection.secondaryColors.map(({ name, zona }) => (zona ? `${name} (${zona})` : name)).join(', ')}` : ''}` : 'ninguna (no es una prenda que la app maneje)',
    );
  }
  return detection;
}
