/**
 * Lo que se dicen la app y la Edge Function `referentes`. Este archivo termina adentro de la función publicada
 * (ver scripts/build-referentes-function.js): no puede importar nada de React Native ni de Expo.
 */
import type { FichaEstilo, ResultadoFicha } from '../../domain/entities/FichaEstilo';
import type { PrendaDeFoto } from '../../domain/entities/PrendaDeFoto';
import type { ClaveDeEstilo, GeneroReferente, LookReferente, PrendaClave, ResultadoReferente } from '../../domain/entities/Referente';
import type { FotoCandidata } from '../../domain/entities/VersionReferente';

/** Fichas nuevas que puede armar cada persona por día. Las que ya existen no cuentan. */
export const LIMITE_FICHAS_POR_DIA = 10;
/** A cuántas personas se les pide todo a Wikidata en una búsqueda: cada una pesa unos 180 KB. También es el máximo de resultados. */
export const MAX_PERSONAS_POR_BUSQUEDA = 6;
export const EDAD_MINIMA = 18;
/** Cuántas fotos que todavía no miró la IA puede pedir cada cuenta por día. Las ya analizadas no cuentan. */
export const LIMITE_FOTOS_POR_DIA = 20;

/** Cuántas fotos en miniatura se le muestran a la IA para que elija los looks, en una sola consulta. */
export const MAX_CANDIDATAS_LOOKS = 40;
/** Alto mínimo de la foto original, en píxeles. */
export const ALTO_MINIMO_LOOK = 600;
/** Cuántos looks se guardan: los que se ven (LOOKS_A_LA_VISTA) y los de reserva. */
export const MAX_LOOKS = 12;
/** Con menos fotos buenas que estas, la ficha no sale de las fotos: se arma con lo que la IA sabe de la persona. */
export const MIN_LOOKS_PARA_FICHA = 3;

/**
 * 'buscar' encuentra personas. `sesion` y `turno` son para cortar la búsqueda anterior del mismo teléfono: los manda la app,
 * y sin ellos (una app vieja) no se corta ninguna.
 * 'ficha' arma la de alguien nuevo, con sus looks. 'looks' es para las que ya existen sin looks (las viejas, o las que se
 * armaron cuando las fotos fallaron) o con una parte: busca lo que falta, rehace la ficha si alcanza y devuelve las dos cosas.
 * No cuenta en el límite de fichas. `proximoIntento` (ISO) dice si está todo: null = sí, y si no hay looks es porque de verdad
 * no hay. Con una fecha, algo falló o falta una parte, y es desde cuándo se puede volver a probar.
 *
 * Las versiones personales: 'puede_elegir' dice si se pueden armar (una función vieja no conoce el pedido). 'candidatas'
 * devuelve las fotos para elegir: las guardadas o, si vencieron, unas nuevas. 'mas_candidatas' suma las de otra
 * búsqueda, una sola vez por referente entre todas las cuentas. 'version' arma la ficha de la cuenta con las
 * fotos que eligió: `fotos` son ids de FotoCandidata, nunca direcciones.
 *
 * 'prendas' dice qué lleva puesto la persona en una foto de ese referente. `foto` es su id (ver idDeFoto), nunca su dirección.
 * Cada foto la mira la IA una sola vez para todas las cuentas; una lista vacía = se miró y no se distingue la ropa.
 */
export type PedidoReferentes =
  | { accion: 'buscar'; texto: string; sesion?: string; turno?: number }
  | { accion: 'ficha'; id: string }
  | { accion: 'looks'; id: string }
  | { accion: 'puede_elegir' }
  | { accion: 'candidatas'; id: string }
  | { accion: 'mas_candidatas'; id: string }
  | { accion: 'version'; id: string; fotos: string[] }
  | { accion: 'prendas'; id: string; foto: string };

/** Los errores van con un código en el cuerpo; un 404 sin este formato es del propio Supabase: la función no existe. */
export type CodigoError =
  | 'no_autorizado'
  | 'pedido_invalido'
  | 'no_encontrado'
  | 'sin_informacion'
  | 'limite_diario'
  | 'foto_desconocida' // esa foto, o alguna de las elegidas, no es de ese referente (o ya no)
  | 'no_disponible' // faltan las tablas o el secreto GEMINI_API_KEY
  | 'error';

export type RespuestaReferentes =
  | { resultados: ResultadoReferente[]; exactos: string[]; parecidas: boolean }
  | { ficha: FilaReferente }
  | { looks: LookReferente[]; ficha: FilaReferente | null; proximoIntento: string | null }
  | { puedeElegir: boolean }
  | { candidatas: FotoCandidata[]; puedeBuscarMas: boolean }
  | { version: FilaVersion }
  | { prendas: PrendaDeFoto[] }
  | { error: CodigoError };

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

/** Lo que se rehace al ver las fotos. El nombre, el género y la foto de perfil salen de Wikidata: esos no se tocan. */
export type EstiloDeFila = Omit<
  FilaReferente,
  'wikidata_id' | 'nombre' | 'genero' | 'foto_url' | 'foto_autor' | 'foto_licencia' | 'foto_licencia_url' | 'foto_pagina_url'
>;

/** Una fila de public.user_referente_versiones, sin la cuenta. La función la escribe; la app la lee y la puede borrar. */
export interface FilaVersion extends EstiloDeFila {
  wikidata_id: string;
  looks: LookReferente[]; // en el orden elegido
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

/** Una foto de la web que pasó el filtro y todavía no miró la IA. */
export interface CandidataLook extends LookReferente {
  titulo: string; // todo lo que se dice de ella, en un renglón. Es texto de terceros, y puede estar vacío
  /** Ningún texto nombra a nadie: es un pin que Pinterest encontró para esa persona. Sin valor, la nombra (también las de antes). */
  sinNombre?: true;
}

/** La miniatura de una candidata, ya descargada. */
export interface MiniaturaLook {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  base64: string;
}

/** Lo que mira la IA de cada candidata. De quién es la foto lo dicen sus textos: nunca se le pide que reconozca la cara. */
export interface CandidataConMiniatura {
  titulo: string;
  sitio: string;
  sinNombre?: true; // ver CandidataLook
  miniatura: MiniaturaLook;
}

export interface LooksYFicha {
  /**
   * Por su lugar en la lista que se mandó (desde 0), en el orden en que se muestran. Como mucho MAX_LOOKS: los que eligió la IA
   * y, si no llegan a LOOKS_A_LA_VISTA, otras candidatas que nombran a la persona.
   */
  elegidas: number[];
  /** Cómo se viste según la ropa de las elegidas. null = son menos de MIN_LOOKS_PARA_FICHA, o lo que mandó la IA no alcanza. */
  ficha: FichaEstilo | null;
}

/** En UNA consulta: la IA elige los looks y arma la ficha con la ropa que se ve en ellos. Lanza un error si no respondió. */
export type ElegirLooksYFicha = (
  persona: Pick<PersonaPublica, 'nombre' | 'alias' | 'instagram'>,
  candidatas: readonly CandidataConMiniatura[],
) => Promise<LooksYFicha>;

/**
 * La ficha de las fotos que eligió una cuenta, en UNA consulta. No recibe quién es ni los títulos: solo mira la ropa.
 * Lanza un error si la IA no respondió.
 */
export type ArmarEstiloDeFotos = (fotos: readonly MiniaturaLook[]) => Promise<ResultadoFicha>;

/** Una fila de public.referente_fotos_prendas: lo que vio la IA en una foto. La función la escribe y la app la lee. */
export interface FilaPrendasDeFoto {
  wikidata_id: string;
  foto_id: string;
  prendas: PrendaDeFoto[]; // vacía = se miró y no se distingue la ropa
}

/** 'invalida' = contestó, pero no se entiende: no se guarda y se puede volver a pedir. */
export type ResultadoPrendas = { tipo: 'prendas'; prendas: PrendaDeFoto[] } | { tipo: 'invalida' };

/**
 * Qué lleva puesto la persona protagonista de una foto, en UNA consulta. No recibe quién es: solo mira la ropa. Lanza un error si
 * la IA no respondió.
 */
export type MirarPrendas = (foto: MiniaturaLook) => Promise<ResultadoPrendas>;
