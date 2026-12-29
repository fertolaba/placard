import { FORMALIDADES } from '../../domain/entities/Formality';
import { ALL_GARMENT_CUTS, CALZADO_TIPOS, ESTAMPADOS, GARMENT_CATEGORIES, MAX_SECONDARY_COLORS } from '../../domain/entities/Garment';
import { GARMENT_COLORS } from '../../domain/services/garmentColors';
import type { GarmentTypeDetection } from '../../domain/services/CategoryDetector';
import { parseGarmentAnalysis } from '../../domain/services/garmentAnalysis';
import {
  GARMENT_CATEGORY_DEFINITIONS,
  GARMENT_COLOR_NAMES_LIST,
  GARMENT_CUT_DEFINITIONS,
  GARMENT_FORMALITY_DEFINITIONS,
} from './garmentDefinitions';
import { askGemini, fetchGeminiText, GEMINI_MODEL, GeminiApiError, type GeminiOptions, type GeminiRequest } from './geminiClient';

export { GEMINI_MODEL, GeminiApiError, MAX_RETRY_DELAY_MS, RETRY_DELAYS_MS, type GeminiOptions } from './geminiClient';

/** La foto en base64 (sin el prefijo "data:…;base64,") y su formato. */
export interface GeminiImage {
  base64: string;
  mimeType: string;
}

const LOG = '[detección de prenda]';

const PROMPT = `Mirá la foto y decí qué prenda es. Usá nombres comunes en Argentina (Remera, Musculosa, Camisa, Chomba, Buzo, Sweater, Campera, Abrigo, Top, Crop top, Corset, Body, Jean, Pantalón, Jogger, Short, Bermuda, Pollera, Minifalda, Calza, Zapatillas, Botas, Sandalias, Ojotas, Zapatos). Si es ropa deportiva o técnica (una campera tipo Nike Tech o de nylon deportivo, un buzo de entrenamiento, un conjunto deportivo), decilo en el tipo: "Campera deportiva", "Buzo deportivo".
- categoria: elegí uno de estos valores exactos.
${GARMENT_CATEGORY_DEFINITIONS}
- esPrenda: false si la foto no muestra una sola prenda de esas categorías (por ejemplo un vestido, un accesorio, o algo que no es ropa).
- manga: "larga" o "corta" para "arriba" y "top" (sin mangas o de tiras cuenta como "corta"); "no_aplica" para "abajo", "pollera" y "calzado".
- temporadas: en qué épocas se usa, según el largo de manga y el tipo de prenda. Manga larga: ["entretiempo", "invierno"]. Manga corta o sin mangas: ["verano"]. Abrigos gruesos y botas: ["invierno"]. Sandalias y ojotas: ["verano"]. Prendas que sirven todo el año (por ejemplo, zapatillas): las tres.
- Ropa de abajo: pantalones largos y jeans (también joggers y calzas largas): ["entretiempo", "invierno"]. Shorts y bermudas: ["verano"].
- Polleras: mini o de tela liviana: ["verano"]. Midi o larga de tela liviana: ["verano", "entretiempo"]. De tela gruesa (lana, cuero, corderoy): ["entretiempo", "invierno"].
- corte: mirá la silueta de la prenda (qué tan pegada va al cuerpo, el ancho y el largo) y elegí uno de estos valores exactos.
${GARMENT_CUT_DEFINITIONS}
- calzado_tipo: solo para calzado; para "arriba", "top", "abajo" y "pollera" devolvé "no_aplica". Elegí por el perfil de la suela y la altura de la caña; si dudás entre "baja" y "gruesa", mirá el grosor de la suela.
  - "baja": zapatilla baja deportiva o urbana (Dunk low, Air Force 1 low, Samba, Stan Smith, zapatillas de skate bajas).
  - "gruesa": suela gruesa o plataforma (zapatillas chunky, suela notoriamente alta).
  - "alta": zapatilla de caña alta que cubre el tobillo (Jordan 1, botas de básquet, Dunk high).
  - "botita": bota o botita (Timberland, borcegos, botas tácticas o militares).
  - Mocasines y zapatos de vestir: "baja" (y es_clasica true).
- color_dominante: el color que ocupa más superficie de la prenda (no del fondo ni de la piel). Elegí el nombre más parecido de esta lista, escrito exactamente igual: ${GARMENT_COLOR_NAMES_LIST}.
- colores_secundarios: los colores de los detalles que se ven a simple vista (rayas, estampa, logo, escudo, cuello, puños, costuras contrastantes, suela de un calzado), de más a menos visible, como mucho ${MAX_SECONDARY_COLORS}. Mismos nombres exactos de la lista. No repitas el dominante ni pongas sombras o pliegues del mismo color. Si la prenda es lisa, devolvé [].
- es_deportiva: true SOLO para camisetas de fútbol con mangas (de un club, de una selección o retro: suelen tener escudo, sponsor o número), shorts de fútbol y botines. false para todo lo demás: musculosas y cualquier prenda sin mangas, camisetas de otros deportes (básquet/NBA, NFL, hockey, rugby, béisbol), ropa de entrenamiento o gimnasio y ropa urbana cómoda (una remera lisa, un buzo, un jogger, unas zapatillas urbanas). Ejemplos: musculosa de la NBA → false; camiseta de Boca → true; camiseta de manga corta de River → true.
- es_clasica: true para camisas, chombas o polos, sweaters o cardigans finos y lisos, blazers, pantalones de vestir o sastreros (incluidos los de pinzas y los chinos), polleras lápiz o tableadas de tela fina, mocasines y zapatos de vestir. false para remeras (lisas o estampadas), buzos y hoodies, camperas deportivas o técnicas, joggers, jeans, shorts, cualquier prenda oversize o baggy, zapatillas, botas urbanas y ropa deportiva. Si no es claramente clásica, false.
- estampado: cuánto texto, logo o dibujo tiene la prenda a la vista.
  - "liso": sin logos ni textos visibles (rayas, cuadros o costuras contrastantes cuentan como liso).
  - "logo": un logo o texto chico (por ejemplo, el swoosh de Nike o un escudo chico en el pecho).
  - "grafico": una estampa, letras o un dibujo grande y protagonista (letras grandes en el pecho o la espalda, un estampado de banda, un personaje).
  - Si es calzado, usá los mismos valores pero con este significado:
    - "liso": un solo color o tonos muy parecidos, sin marca visible o casi invisible.
    - "logo": colores neutros (negro, blanco, gris, beige, marrón) con logo o detalles de marca visibles. Ejemplos: Samba blanca y negra, Dunk blanca y negra.
    - "grafico": dos o más colores en zonas grandes con al menos uno fuerte (no neutro), o una textura o un material llamativo, o un logo enorme. Ejemplos: Jordan 1 roja, Dunk multicolor.
    - Si dudás entre "logo" y "grafico" y hay un color fuerte en una zona grande, elegí "grafico".
- formalidad: elegí uno de estos valores exactos.
${GARMENT_FORMALITY_DEFINITIONS}`;

/** Esquema de la respuesta: Gemini devuelve un JSON que lo cumple. */
const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    esPrenda: { type: 'BOOLEAN' },
    tipo: { type: 'STRING' },
    categoria: { type: 'STRING', enum: [...GARMENT_CATEGORIES] },
    manga: { type: 'STRING', enum: ['larga', 'corta', 'no_aplica'] },
    temporadas: { type: 'ARRAY', items: { type: 'STRING', enum: ['verano', 'entretiempo', 'invierno'] } },
    // El esquema no puede atar el corte a la categoría: eso lo revisa parseGarmentAnalysis.
    corte: { type: 'STRING', enum: [...ALL_GARMENT_CUTS, 'no_aplica'] },
    // Tampoco puede atarlo a "calzado": parseGarmentAnalysis lo descarta en las demás categorías.
    calzado_tipo: { type: 'STRING', enum: [...CALZADO_TIPOS, 'no_aplica'] },
    es_deportiva: { type: 'BOOLEAN' },
    es_clasica: { type: 'BOOLEAN' },
    estampado: { type: 'STRING', enum: [...ESTAMPADOS] },
    formalidad: { type: 'STRING', enum: [...FORMALIDADES] },
    color_dominante: { type: 'STRING', enum: GARMENT_COLORS.map((color) => color.name) },
    colores_secundarios: {
      type: 'ARRAY',
      items: { type: 'STRING', enum: GARMENT_COLORS.map((color) => color.name) },
      maxItems: MAX_SECONDARY_COLORS,
    },
  },
  required: ['esPrenda', 'tipo', 'categoria', 'manga', 'temporadas', 'corte', 'calzado_tipo', 'es_deportiva', 'es_clasica', 'estampado', 'formalidad', 'color_dominante', 'colores_secundarios'],
  // El mismo orden que el PROMPT. Los colores van antes que el estampado: en un calzado, el estampado depende de ellos.
  propertyOrdering: [
    'esPrenda',
    'tipo',
    'categoria',
    'manga',
    'temporadas',
    'corte',
    'calzado_tipo',
    'color_dominante',
    'colores_secundarios',
    'es_deportiva',
    'es_clasica',
    'estampado',
    'formalidad',
  ],
};

const garmentRequest = (image: GeminiImage): GeminiRequest => ({
  parts: [{ inline_data: { mime_type: image.mimeType, data: image.base64.replace(/^data:[^;]+;base64,/, '') } }, { text: PROMPT }],
  responseSchema: RESPONSE_SCHEMA,
});

const withGarmentLog = (options: GeminiOptions): GeminiOptions => ({ logLabel: LOG, ...options });

/** Manda la foto a Gemini una vez y devuelve el texto JSON que respondió el modelo. */
export function fetchGeminiAnalysis(image: GeminiImage, options: GeminiOptions): Promise<string> {
  return fetchGeminiText(garmentRequest(image), withGarmentLog(options));
}

/** Lo mismo, con reintentos y el modelo alternativo. Devuelve el texto y qué modelo respondió. */
export function analyzeWithFallback(image: GeminiImage, options: GeminiOptions): Promise<{ text: string; model: string }> {
  return askGemini(garmentRequest(image), withGarmentLog(options));
}

/** Servicio principal: manda la foto a Gemini y devuelve la prenda, su categoría y en qué épocas se usa. */
export async function detectGarmentCategory(image: GeminiImage, options: GeminiOptions): Promise<GarmentTypeDetection | null> {
  const { text, model } = await analyzeWithFallback(image, options);
  const primary = options.model || GEMINI_MODEL;
  if (__DEV__) console.log(`${LOG} respondió el modelo ${model}${model === primary ? '' : ' (alternativo)'}`);
  if (__DEV__) console.log('[detección de prenda] resultado de la IA:', text);

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new GeminiApiError(0, 'Gemini devolvió un JSON inválido.');
  }
  const detection = parseGarmentAnalysis(raw);
  if (__DEV__) {
    console.log(
      '[detección de prenda] categoría asignada:',
      detection ? `${detection.type} → ${detection.category} · manga ${detection.sleeve ?? 'no aplica'} · épocas ${detection.seasons?.join(', ') ?? 'sin deducir'} · corte ${detection.cut ?? 'sin deducir'}${detection.calzadoTipo ? ` · calzado ${detection.calzadoTipo}` : ''}${detection.sporty ? ' · deportiva' : ''}${detection.classic ? ' · clásica' : ''}${detection.estampado ? ` · estampado ${detection.estampado}` : ''}${detection.formalidad ? ` · ${detection.formalidad}` : ''} · color ${detection.dominantColor?.name ?? 'sin deducir'}${detection.secondaryColors.length > 0 ? ` + ${detection.secondaryColors.map((color) => color.name).join(', ')}` : ''}` : 'ninguna (no es una prenda que la app maneje)',
    );
  }
  return detection;
}
