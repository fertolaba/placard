import { GARMENT_COLORS } from '../../domain/services/garmentColors';

/**
 * Cómo se le explican a la IA las categorías, los cortes, la formalidad y los colores. Lo comparten el prompt de las
 * prendas y el de los referentes: si cada uno las definiera a su manera, el "Tenés N de M" compararía cosas distintas.
 */

export const GARMENT_CATEGORY_DEFINITIONS = `  - "top": prenda de arriba femenina, corta o de tiras, que suele dejar ver hombros, escote o cintura: top de tiras, crop top, top strapless o bandeau, corset, corpiño deportivo usado como prenda, body, top halter.
  - "arriba": el resto de las prendas de arriba: remeras, musculosas comunes, camisas, chombas, buzos, sweaters, camperas, abrigos.
  - "pollera": falda de cualquier largo (mini, midi o larga), también la pollera-short. Se reconoce porque es una sola pieza de tela que cae desde la cintura sin separarse en dos piernas.
  - "abajo": pantalones, jeans, joggers, calzas, shorts y bermudas (todo lo que tiene dos piernas).
  - "calzado": zapatillas, zapatos, botas, sandalias, ojotas.`;

export const GARMENT_CUT_DEFINITIONS = `  - Arriba: "ajustado" (pegada al cuerpo), "regular" (calce clásico, ni pegada ni suelta), "oversize" (holgada, hombros caídos, más grande que el talle), "boxy" (recta y ancha, de forma cuadrada, largo hasta la cadera), "cropped" (corta, deja ver la cintura).
  - Top: "ajustado" (pegado al cuerpo, como un corset o un body), "regular" (calce clásico), "oversize" (holgado), "cropped" (corto, deja ver la cintura).
  - Abajo: "skinny" (pegado a toda la pierna), "slim" (angosto pero no pegado), "straight" (recto desde la cadera hasta el tobillo), "baggy" (holgado, con mucha tela, suele angostarse abajo), "wide leg" (ancho desde la cadera y en toda la pierna), "flared" (acampanado, oxford o pata de elefante: ajustado hasta la rodilla y se abre recién de la rodilla para abajo).
  - Pollera: "lápiz" (angosta y pegada, se cierra hacia la rodilla), "recta" (cae derecha desde la cadera, sin abrirse), "acampanada" (se abre desde la cintura en forma de A, sin pliegues marcados), "tableada" (con tablas o pliegues planchados, como la de colegio o una plisada), "cruzada" (envolvente o wrap: una tela se cruza sobre la otra adelante).
  - Calzado: "no_aplica".`;

export const GARMENT_FORMALITY_DEFINITIONS = `  - "clasico": sastrería, pantalón de vestir o sastrero, camisa, chomba, piloto, blazer, mocasines y zapatos de vestir.
  - "casual": remera, jean, buzo liso, sweater, campera urbana, zapatilla urbana.
  - "deportivo": jogger, pantalón o campera tech (tipo Nike Tech) o de nylon deportivo, ropa de entrenamiento, camiseta de fútbol o de básquet, botines.`;

/** Los nombres de GARMENT_COLORS entre comillas, para pedir "escrito exactamente igual". */
export const GARMENT_COLOR_NAMES_LIST = GARMENT_COLORS.map((color) => `"${color.name}"`).join(', ');
