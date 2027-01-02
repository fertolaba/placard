import type { Formalidad } from '../entities/Formality';
import type { CalzadoTipo, ColorSecundario, DetalleDePrenda, Estampado, GarmentCategory, Material, Subtipo, ZonaDeColor } from '../entities/Garment';
import type { Season } from '../entities/Season';
import type { Grosor } from './climaPorTela';
import type { GarmentColor } from './garmentColors';
import type { Punta } from './orientacion';

/** Largo de manga que se ve en la foto. */
export type SleeveLength = 'larga' | 'corta' | 'sin_mangas';

/** Qué prenda parece ser: su tipo ("Remera", "Crop top", "Pollera") y a cuál de las categorías de la app pertenece. */
export interface GarmentTypeDetection {
  type: string;
  category: GarmentCategory;
  sleeve: SleeveLength | null; // null = no se sabe o no aplica (solo "arriba" y "top" tienen mangas)
  grosor: Grosor | null; // qué tan gruesa se ve la tela, para el clima; null = no se distingue o no es "arriba" ni "top"
  seasons: Season[] | null; // en "arriba" y "top", las decide climaPorTela; null = no se pudo deducir
  cut: string | null; // corte deducido de la silueta (uno de GARMENT_CUTS[category]); null = no se sabe o no aplica (calzado)
  croppedEnDuda: boolean; // extendida y con un largo que podría ser cropped o no: se pregunta. Mientras tanto, `cut` nunca es "cropped"
  calzadoTipo: CalzadoTipo | null; // solo calzado (viene de "calzado_tipo", ya filtrado); null = no se sabe o no es calzado
  sporty: boolean; // camiseta de fútbol; la IA también marca shorts de fútbol y botines (viene de "es_deportiva", ya filtrado)
  classic: boolean; // prenda clásica o formal (viene de "es_clasica", ya filtrado)
  estampado: Estampado | null; // liso, logo chico o estampa grande (de "estampado"); null = no lo dijo o dijo otra cosa
  formalidad: Formalidad | null; // clásico, casual o deportivo (de "formalidad"); null = no lo dijo o dijo otra cosa
  subtipo: Subtipo | null; // uno de GARMENT_SUBTIPOS[category]; null = no se distingue
  material: Material | null; // null = no se distingue
  dominantColor: GarmentColor | null; // el color que ocupa más superficie de la prenda (de "color_dominante"); null = no lo dijo
  secondaryColors: ColorSecundario[]; // los otros colores (de "colores_secundarios"), sin el dominante; vacío si es lisa
  modelo: string | null; // solo calzado: marca y línea ("Nike SB Dunk Low"), hasta 40 letras; null = no está seguro o no es calzado
  punta: Punta | null; // solo calzado: hacia qué lado de la foto apunta; null = no se sabe o no es calzado
}

/** Avisos mientras se analiza: la IA está con mucha demanda y se vuelve a intentar. */
export interface DetectionHooks {
  onRetry?: () => void;
}

/** Por qué no hubo análisis: la IA siguió saturada después de los reintentos, o falló otra cosa (red, clave, foto). */
export type DetectionFailure = 'saturated' | 'failed';

/** El detector la lanza cuando no pudo mirar la foto (distinto de null, que es "no es una prenda que la app maneje"). */
export class DetectionUnavailableError extends Error {
  constructor(
    public readonly reason: DetectionFailure,
    message: string,
  ) {
    super(message);
    Object.setPrototypeOf(this, DetectionUnavailableError.prototype);
    this.name = 'DetectionUnavailableError';
  }
}

/** Lo que devuelve el caso de uso: la detección (null = no es una prenda que la app maneje) o por qué no la hubo. */
export type DetectionResult = { status: 'ok'; detection: GarmentTypeDetection | null } | { status: DetectionFailure };

/** Lo que se distingue en la foto de una prenda ya cargada. `zonas` va por nombre de color, de los que se preguntaron. */
export interface DetalleVisto extends DetalleDePrenda {
  zonas?: ReadonlyMap<string, ZonaDeColor>;
}

/** Lo mismo, para completar los datos de una prenda ya cargada. */
export type DetalleResult = { status: 'ok'; detalle: DetalleVisto } | { status: DetectionFailure };

/** Hacia dónde apunta un calzado ya cargado. `punta` null = no se sabe. */
export type PuntaResult = { status: 'ok'; punta: Punta | null } | { status: DetectionFailure };

/** Mira una foto y dice qué prenda es (null si no es una prenda que la app maneje). Lanza DetectionUnavailableError si no pudo mirarla. */
export interface CategoryDetector {
  detect(photoUri: string, hooks?: DetectionHooks): Promise<GarmentTypeDetection | null>;
  /**
   * Mira solo la tela, el subtipo y si cada uno de estos colores secundarios (por nombre) es una zona grande o un detalle, en una
   * prenda que ya está cargada con esa categoría. Lo que no se distingue no viene. null = sin IA configurada. Lanza
   * DetectionUnavailableError si no pudo mirarla.
   */
  detectDetalle(photoUri: string, category: GarmentCategory, colores: readonly string[], hooks?: DetectionHooks): Promise<DetalleVisto | null>;
  /**
   * Mira solo hacia dónde apunta un calzado que ya está cargado. `punta` null = no se sabe. null = sin IA configurada. Lanza
   * DetectionUnavailableError si no pudo mirarlo.
   */
  detectPunta(photoUri: string, hooks?: DetectionHooks): Promise<{ punta: Punta | null } | null>;
}
