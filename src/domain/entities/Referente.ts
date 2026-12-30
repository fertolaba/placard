import type { Formalidad } from './Formality';
import type { Garment, GarmentCategory } from './Garment';
import type { StyleId } from './StyleReference';

export const ESTILOS_REFERENTE = ['Streetwear', 'Clásico', 'Minimal', 'Vanguardia'] as const;
export type EstiloReferente = (typeof ESTILOS_REFERENTE)[number];

/** Qué estilo de Outfits se preselecciona desde cada referente. Minimal todavía no tiene un equivalente en el catálogo. */
export const ESTILO_OUTFIT: Partial<Record<EstiloReferente, StyleId>> = {
  Streetwear: 'streetwear',
  Clásico: 'old-money',
  Vanguardia: 'techwear',
};

/** A qué perfil se muestra un referente: 'unisex' (o sin dato) se muestra a todos. Ver referentesParaPerfil. */
export const GENEROS_REFERENTE = ['male', 'female', 'unisex'] as const;
export type GeneroReferente = (typeof GENEROS_REFERENTE)[number];

/**
 * Cuánta estampa admite el estilo del referente: 'solo-liso' (descarta estampas grandes y relega los logos),
 * 'logo-ok' (descarta estampas grandes) o 'grafico-ok' (todo vale). Ver referenteFit.
 */
export const TOLERANCIAS_GRAFICAS = ['solo-liso', 'logo-ok', 'grafico-ok'] as const;
export type ToleranciaGrafica = (typeof TOLERANCIAS_GRAFICAS)[number];

export interface ClaveDeEstilo {
  titulo: string;
  descripcion: string;
}

/** Una prenda del look del referente. El corte es informativo: no cuenta para el match. */
export interface PrendaClave {
  nombre: string;
  categoria: GarmentCategory;
  colorHex: string; // formato #RRGGBB
  corte?: string;
}

/** Una foto de Wikimedia Commons con lo que su licencia obliga a mostrar. Sin licencia conocida, no hay foto. */
export interface FotoReferente {
  url: string;
  autor: string | null; // null = la licencia no obliga a nombrarlo (dominio público) y Commons no lo dice
  licencia: string; // "CC BY-SA 4.0", "Public domain"…
  licenciaUrl: string | null;
  paginaUrl: string | null; // la página de la foto en Commons
}

/** Cuántos looks se ven en la ficha. Los demás son de reserva: entran cuando una foto no carga o alguien la oculta. */
export const LOOKS_A_LA_VISTA = 6;
/** Las direcciones más largas se descartan: son parte de la clave de la tabla de fotos ocultas. */
export const MAX_LARGO_URL_LOOK = 1000;

/**
 * Una foto de la web donde se ve cómo se viste. Se buscan una sola vez por persona y las ven todos, la mejor primero.
 * Se guardan solo las direcciones, nunca la imagen: por eso puede dejar de cargar.
 */
export interface LookReferente {
  url: string; // la imagen original, en el sitio que la publicó. La identifica: no se repite en una ficha
  miniatura: string; // la chica del buscador. De la de Pinterest sale también la mediana (ver lugaresDeLooks)
  paginaUrl: string; // la página donde está publicada
  sitio: string; // "Pinterest", "Instagram", "GQ"…
}

/** Una foto que sumó la cuenta con sesión a la ficha de un referente. No la ve nadie más. */
export interface FotoPropia {
  id: string;
  referenteId: string; // de cualquiera: los cargados a mano ("drake") o los del buscador ("Q615")
  uri: string; // dirección para mostrarla; vence
}

export interface Referente {
  id: string; // los cargados a mano, un nombre ("drake"); los del buscador, su id de Wikidata ("Q615")
  nombre: string;
  iniciales: string;
  colorAvatar: string;
  colorTarjeta: string; // fondo de su tarjeta en el carrusel de destacados
  estilo: EstiloReferente;
  etiquetas: string[]; // las que se muestran en el detalle
  resumen: string;
  claves: ClaveDeEstilo[];
  paleta: string[]; // 3 o 4 colores (#RRGGBB)
  prendasClave: PrendaClave[];
  destacado: boolean;
  gender?: GeneroReferente;
  /** Formalidad que predomina en sus fotos. Sin dato = no filtra por formalidad. */
  formality?: Formalidad;
  /** Rango admitido, de lo más formal a lo más deportivo. Sin rango: un nivel para cada lado del predominante. */
  formalityRange?: readonly [Formalidad, Formalidad];
  /** Tolerancia a estampas. Sin dato = no filtra por estampado. */
  graphics?: ToleranciaGrafica;
  /** Solo los del buscador: los cargados a mano usan las fotos del proyecto (ver referenteImages). */
  foto?: FotoReferente;
  /**
   * Solo los cargados a mano: quién es en Wikidata y a qué se dedica. Con esto el buscador sabe que el que llega de internet
   * es el mismo y no lo repite.
   */
  enWikidata?: { id: string; ocupacion: string };
  /** true = la ficha la armó la IA (viene de referentes_catalogo). Sin dato = cargado a mano. */
  generadaConIA?: boolean;
}

const ID_WIKIDATA = /^Q[1-9]\d{0,11}$/;

/** Si el id es de un referente del buscador (Wikidata) y no de uno cargado a mano. */
export const esIdDeWikidata = (id: unknown): id is string => typeof id === 'string' && ID_WIKIDATA.test(id);

/** Una persona en la lista del buscador. Si es de internet puede no tener ficha todavía: se arma al tocarla. */
export interface ResultadoReferente {
  id: string; // el de su ficha: el de Wikidata ("Q615") o, si es uno cargado a mano, el suyo ("drake")
  wikidataId?: string; // solo los cargados a mano, para no repetirlos cuando llegan de internet
  nombre: string;
  ocupacion: string;
  fotoUrl: string | null;
  apodos?: readonly string[]; // solo los de la lista de artistas de la app: sus otros nombres, con los que también se lo encuentra
}

/** Los grupos de la lista de artistas de la app. */
export const CATEGORIAS_ARTISTA = ['Urbano', 'Argentina', 'Rap y R&B', 'Pop', 'K-pop', 'Modelos', 'Actores'] as const;
export type CategoriaArtista = (typeof CATEGORIAS_ARTISTA)[number];

/** Uno de la lista de artistas de la app: los que el buscador muestra al instante. */
export interface Artista extends ResultadoReferente {
  categoria: CategoriaArtista;
}

/** Cuánto del look del referente se puede armar con el placard. */
export interface MatchReferente {
  tengo: number;
  total: number;
  porcentaje: number; // 0 a 100
  encontradas: { prenda: PrendaClave; garment: Garment }[];
  faltantes: PrendaClave[];
}
