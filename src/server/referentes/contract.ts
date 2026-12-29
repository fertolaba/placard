/**
 * Lo que se dicen la app y la Edge Function `referentes`. Este archivo termina adentro de la función publicada
 * (ver scripts/build-referentes-function.js): no puede importar nada de React Native ni de Expo.
 */
import type { FichaEstilo, ResultadoFicha } from '../../domain/entities/FichaEstilo';
import type { ClaveDeEstilo, GeneroReferente, LookReferente, PrendaClave, ResultadoReferente } from '../../domain/entities/Referente';

/** Fichas nuevas que puede armar cada persona por día. Las que ya existen no cuentan. */
export const LIMITE_FICHAS_POR_DIA = 10;
export const MAX_RESULTADOS = 8;
export const EDAD_MINIMA = 18;

/** Cuántas fotos en miniatura se le muestran a la IA para que elija los looks, en una sola consulta. */
export const MAX_CANDIDATAS_LOOKS = 30;
/** Alto mínimo de la foto original, en píxeles. */
export const ALTO_MINIMO_LOOK = 600;
/** Cuántos looks se guardan: los que se ven (LOOKS_A_LA_VISTA) y los de reserva. */
export const MAX_LOOKS = 12;
/** Con menos fotos buenas que estas, la ficha no sale de las fotos: se arma con lo que la IA sabe de la persona. */
export const MIN_LOOKS_PARA_FICHA = 3;

/**
 * 'ficha' arma la de alguien nuevo, con sus looks. 'looks' es para las que ya existen sin looks (las viejas, o las que se
 * armaron un día en que las fotos fallaron): los busca, rehace la ficha con ellos y devuelve las dos cosas. No cuenta en
 * el límite.
 */
export type PedidoReferentes = { accion: 'buscar'; texto: string } | { accion: 'ficha'; id: string } | { accion: 'looks'; id: string };

/** Los errores van con un código en el cuerpo; un 404 sin este formato es del propio Supabase: la función no existe. */
export type CodigoError =
  | 'no_autorizado'
  | 'pedido_invalido'
  | 'no_encontrado'
  | 'sin_informacion'
  | 'limite_diario'
  | 'no_disponible' // faltan las tablas o el secreto GEMINI_API_KEY
  | 'error';

export type RespuestaReferentes = { resultados: ResultadoReferente[] } | { ficha: FilaReferente } | { looks: LookReferente[]; ficha: FilaReferente | null } | { error: CodigoError };

/** Una fila de public.referentes_catalogo. La función la escribe y la app la lee: las columnas son estas. */
export interface FilaReferente {
  wikidata_id: string;
  nombre: string;
  genero: GeneroReferente;
  descripcion: string; // el resumen
  estilo: string; // EstiloReferente
  estilos: string[]; // las etiquetas
  paleta: string[];
  cortes: string[];
  prendas: PrendaClave[];
  claves: ClaveDeEstilo[];
  formalidad: string | null;
  formalidad_min: string | null; // el extremo más formal del rango
  formalidad_max: string | null; // el extremo más deportivo
  tolerancia_estampas: string | null;
  foto_url: string | null;
  foto_autor: string | null;
  foto_licencia: string | null;
  foto_licencia_url: string | null;
  foto_pagina_url: string | null;
  confianza: FichaEstilo['confianza'];
}

/** Una persona ya revisada: pública, mayor de edad y con lo que hace falta para pedirle la ficha a la IA. */
export interface PersonaPublica {
  id: string;
  nombre: string;
  ocupacion: string;
  genero: GeneroReferente;
  resumenWikipedia: string;
  /** Sus otros nombres según Wikidata ("Ye"), sin repetir `nombre`. */
  alias: string[];
  /** Su cuenta oficial de Instagram según Wikidata, sin "@". null = no figura. */
  instagram: string | null;
}

/** Le pide a la IA cómo se viste. Lanza un error si la IA no respondió. */
export type GenerarEstilo = (persona: Pick<PersonaPublica, 'nombre' | 'ocupacion' | 'resumenWikipedia'>) => Promise<ResultadoFicha>;

/** Una foto de la web que pasó el filtro y todavía no miró la IA. El título es texto de terceros. */
export interface CandidataLook extends LookReferente {
  titulo: string;
}

/** La miniatura de una candidata, ya descargada. */
export interface MiniaturaLook {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  base64: string;
}

/** Lo que mira la IA de cada candidata. De quién es la foto lo dicen el título y el sitio: nunca se le pide que reconozca la cara. */
export interface CandidataConMiniatura {
  titulo: string;
  sitio: string;
  miniatura: MiniaturaLook;
}

export interface LooksYFicha {
  /** Los elegidos, por su lugar en la lista que se mandó (desde 0), en el orden en que se muestran. Como mucho MAX_LOOKS. */
  elegidas: number[];
  /** Cómo se viste según la ropa de las elegidas. null = son menos de MIN_LOOKS_PARA_FICHA, o lo que mandó la IA no alcanza. */
  ficha: FichaEstilo | null;
}

/** En UNA consulta: la IA elige los looks y arma la ficha con la ropa que se ve en ellos. Lanza un error si no respondió. */
export type ElegirLooksYFicha = (
  persona: Pick<PersonaPublica, 'nombre' | 'alias' | 'instagram'>,
  candidatas: readonly CandidataConMiniatura[],
) => Promise<LooksYFicha>;
