import type { GarmentColor } from '../services/garmentColors';
import type { Formalidad } from './Formality';
import type { Season } from './Season';

// "top" y "pollera" son categorías propias (no variantes de "arriba" y "abajo"): solo se ofrecen en perfiles femeninos.
export const GARMENT_CATEGORIES = ['arriba', 'top', 'abajo', 'pollera', 'calzado'] as const;
export type GarmentCategory = (typeof GARMENT_CATEGORIES)[number];

/** En qué parte del cuerpo va cada categoría: un look lleva una prenda de torso, una de piernas y, si hay, calzado. */
export type BodyZone = 'torso' | 'piernas' | 'pies';
export const CATEGORY_ZONE: Record<GarmentCategory, BodyZone> = {
  arriba: 'torso',
  top: 'torso',
  abajo: 'piernas',
  pollera: 'piernas',
  calzado: 'pies',
};

/** Cortes posibles según la categoría (el calzado no tiene). */
export const GARMENT_CUTS: Record<GarmentCategory, readonly string[]> = {
  arriba: ['ajustado', 'regular', 'oversize', 'boxy', 'cropped'],
  top: ['ajustado', 'regular', 'oversize', 'cropped'],
  abajo: ['skinny', 'slim', 'straight', 'baggy', 'wide leg', 'flared'],
  pollera: ['lápiz', 'recta', 'acampanada', 'tableada', 'cruzada'],
  calzado: [],
};

/** Tipo de calzado, por el perfil de la suela y la altura de la caña. Un mocasín o zapato de vestir es 'baja' + `classic`. */
export const CALZADO_TIPOS = ['baja', 'gruesa', 'alta', 'botita'] as const;
export type CalzadoTipo = (typeof CALZADO_TIPOS)[number];
export const CALZADO_TIPO_LABELS: Record<CalzadoTipo, string> = {
  baja: 'Baja',
  gruesa: 'Gruesa',
  alta: 'Caña alta',
  botita: 'Botita',
};

export const isCalzadoTipo = (value: unknown): value is CalzadoTipo =>
  typeof value === 'string' && (CALZADO_TIPOS as readonly string[]).includes(value);

/**
 * Estampado de la prenda: 'liso' (sin logos ni textos), 'logo' (logo o texto chico, como un swoosh en el pecho) o
 * 'grafico' (estampa, letras o dibujo grande y protagonista). En calzado: un solo color sin marca visible, colores
 * neutros con la marca a la vista, y colores fuertes en zonas grandes, texturas llamativas o un logo enorme.
 */
export const ESTAMPADOS = ['liso', 'logo', 'grafico'] as const;
export type Estampado = (typeof ESTAMPADOS)[number];

/** Cómo se muestra el estampado en la ficha. Los valores guardados son los mismos en todas las categorías. */
export interface EstampadoTexts {
  title: string;
  labels: Record<Estampado, string>;
  examples: Record<Estampado, string>;
}

const ROPA_ESTAMPADO_TEXTS: EstampadoTexts = {
  title: 'Estampado',
  labels: { liso: 'Liso', logo: 'Logo chico', grafico: 'Estampa grande' },
  examples: { liso: 'Sin dibujos', logo: 'Marca en el pecho', grafico: 'Letras, dibujos' },
};

const CALZADO_ESTAMPADO_TEXTS: EstampadoTexts = {
  title: 'Diseño',
  labels: { liso: 'Liso', logo: 'Logo discreto', grafico: 'Llamativo' },
  examples: { liso: 'Un solo color', logo: 'Tonos neutros', grafico: 'Colores fuertes' },
};

export const estampadoTextsFor = (category: GarmentCategory): EstampadoTexts =>
  category === 'calzado' ? CALZADO_ESTAMPADO_TEXTS : ROPA_ESTAMPADO_TEXTS;

export const isEstampado = (value: unknown): value is Estampado =>
  typeof value === 'string' && (ESTAMPADOS as readonly string[]).includes(value);

/** De qué tela es la prenda. Cómo se reconoce cada una está en GARMENT_MATERIAL_DEFINITIONS (garmentDefinitions.ts). */
export const MATERIALES = [
  'cuero', // o símil
  'gamuza',
  'jean',
  'algodon',
  'frisa',
  'punto',
  'lana', // paño
  'tecnico', // nylon, poliéster deportivo
  'corderoy',
  'satinado',
  'sastrero',
  'lona',
] as const;
export type Material = (typeof MATERIALES)[number];
export const MATERIAL_LABELS: Record<Material, string> = {
  cuero: 'Cuero o símil',
  gamuza: 'Gamuza',
  jean: 'Jean',
  algodon: 'Algodón',
  frisa: 'Frisa',
  punto: 'Punto',
  lana: 'Lana o paño',
  tecnico: 'Técnico',
  corderoy: 'Corderoy',
  satinado: 'Satinado',
  sastrero: 'Sastrero',
  lona: 'Lona',
};

export const isMaterial = (value: unknown): value is Material =>
  typeof value === 'string' && (MATERIALES as readonly string[]).includes(value);

/** Qué prenda es exactamente, según la categoría. Cada valor está en una sola. En una pollera es el largo: la forma ya la dice el corte. */
export const GARMENT_SUBTIPOS = {
  arriba: [
    'remera',
    'musculosa',
    'camiseta_deportiva',
    'camisa',
    'chomba',
    'sweater',
    'buzo',
    'buzo_con_capucha',
    'campera_bomber',
    'campera_de_cuero',
    'campera_de_jean',
    'campera_puffer',
    'campera_deportiva',
    'rompeviento',
    'campera_universitaria',
    'blazer',
    'tapado',
    'piloto',
    'chaleco',
  ],
  top: ['top_de_tiras', 'crop_top', 'strapless', 'corset', 'body', 'top_deportivo'],
  abajo: ['jean', 'pantalon_de_vestir', 'chino', 'cargo', 'jogger', 'pantalon_deportivo', 'short', 'bermuda', 'calza'],
  pollera: ['pollera_corta', 'pollera_midi', 'pollera_larga', 'pollera_short'],
  calzado: ['zapatilla', 'zapato', 'mocasin', 'borcego', 'bota', 'sandalia', 'botin'],
} as const satisfies Record<GarmentCategory, readonly string[]>;
export type Subtipo = (typeof GARMENT_SUBTIPOS)[GarmentCategory][number];
export const SUBTIPO_LABELS: Record<Subtipo, string> = {
  remera: 'Remera',
  musculosa: 'Musculosa',
  camiseta_deportiva: 'Camiseta deportiva',
  camisa: 'Camisa',
  chomba: 'Chomba',
  sweater: 'Sweater',
  buzo: 'Buzo',
  buzo_con_capucha: 'Buzo con capucha',
  campera_bomber: 'Campera bomber',
  campera_de_cuero: 'Campera de cuero',
  campera_de_jean: 'Campera de jean',
  campera_puffer: 'Campera puffer',
  campera_deportiva: 'Campera deportiva',
  rompeviento: 'Rompeviento',
  campera_universitaria: 'Campera universitaria',
  blazer: 'Blazer',
  tapado: 'Tapado',
  piloto: 'Piloto',
  chaleco: 'Chaleco',
  top_de_tiras: 'Top de tiras',
  crop_top: 'Crop top',
  strapless: 'Strapless',
  corset: 'Corset',
  body: 'Body',
  top_deportivo: 'Top deportivo',
  jean: 'Jean',
  pantalon_de_vestir: 'Pantalón de vestir',
  chino: 'Chino',
  cargo: 'Cargo',
  jogger: 'Jogger',
  pantalon_deportivo: 'Pantalón deportivo',
  short: 'Short',
  bermuda: 'Bermuda',
  calza: 'Calza',
  pollera_corta: 'Corta',
  pollera_midi: 'Midi',
  pollera_larga: 'Larga',
  pollera_short: 'Pollera short',
  zapatilla: 'Zapatilla',
  zapato: 'Zapato',
  mocasin: 'Mocasín',
  borcego: 'Borcego',
  bota: 'Bota',
  sandalia: 'Sandalia',
  botin: 'Botín de fútbol', // igual que en `sporty`: en la app los botines son los de jugar
};

export const isSubtipoDe = (category: GarmentCategory, value: unknown): value is Subtipo =>
  typeof value === 'string' && (GARMENT_SUBTIPOS[category] as readonly string[]).includes(value);

/** Cuántos colores secundarios se guardan como máximo por prenda. */
export const MAX_SECONDARY_COLORS = 3;

/** Cuánto pesa un color secundario: una parte entera de la prenda (mangas, un panel) o un detalle (letras, costuras, logo, vivos). */
export const ZONAS_DE_COLOR = ['grande', 'detalle'] as const;
export type ZonaDeColor = (typeof ZONAS_DE_COLOR)[number];

export const isZonaDeColor = (value: unknown): value is ZonaDeColor =>
  typeof value === 'string' && (ZONAS_DE_COLOR as readonly string[]).includes(value);

/** Se guarda en el mismo JSON que el resto del color. Sin `zona` = no se sabe: qué se supone lo decide outfitPalette. */
export interface ColorSecundario extends GarmentColor {
  zona?: ZonaDeColor;
}

/** Todos los cortes, sin repetir (para el esquema que se le pide a la IA). */
export const ALL_GARMENT_CUTS: readonly string[] = [...new Set(Object.values(GARMENT_CUTS).flat())];

export interface Garment {
  id: string;
  name: string;
  category: GarmentCategory;
  colorHex: string; // color dominante, formato #RRGGBB
  colorName: string; // nombre del color dominante
  secondaryColors: ColorSecundario[]; // los que no son el dominante (mangas, rayas, estampa, logo, costuras); hasta MAX_SECONDARY_COLORS
  seasons: Season[]; // épocas del año en las que se usa (al menos una)
  corte?: string; // uno de GARMENT_CUTS[category]; opcional
  calzadoTipo?: CalzadoTipo; // solo calzado; sin valor = prenda vieja o no se sabe (no la excluye de ningún estilo)
  estampado?: Estampado; // sin valor = prenda vieja o no se sabe (neutra: no la excluye de ningún referente)
  formalidad?: Formalidad; // clásico, casual o deportivo; sin valor = se deduce del nombre, el corte y los flags (ver garmentFormality)
  subtipo?: Subtipo; // uno de GARMENT_SUBTIPOS[category]; sin valor = no se sabe
  material?: Material; // sin valor = no se sabe
  sporty: boolean; // camiseta de fútbol (la IA también marca shorts de fútbol y botines): en los estilos solo se usa en Blokecore
  classic: boolean; // prenda clásica o formal: camisa, chomba, sweater fino, pantalón de vestir o sastrero, mocasines
  photoRef: string | null; // referencia de la foto en PhotoStorage (es lo que se guarda)
  imageUri: string | null; // dirección lista para mostrar la foto (se calcula desde photoRef)
  createdAt: Date;
}

/** Los dos datos que se pueden completar después con la foto de una prenda ya cargada. */
export type DetalleDePrenda = Pick<Garment, 'subtipo' | 'material'>;

/** Datos editables de una prenda (el id, la fecha y la dirección de la foto los resuelve el repositorio). */
export type NewGarment = Omit<Garment, 'id' | 'createdAt' | 'imageUri'>;