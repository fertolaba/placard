/**
 * Lo que se dicen la app y la Edge Function `reconocer-calzado`. Este archivo termina adentro de la función publicada (ver
 * scripts/build-calzado-function.js): no puede importar nada de React Native ni de Expo.
 */
import {
  MAX_NOMBRE_DE_MODELO,
  RESPUESTAS_AL_MODELO,
  RESULTADOS_DE_MODELO,
  type ModeloEncontrado,
} from '../../domain/entities/ModeloDeCalzado';

/** Búsquedas nuevas que puede gastar cada cuenta por día. Las prendas ya buscadas no cuentan. */
export const LIMITE_CALZADO_POR_DIA = 5;
/** Con menos búsquedas que estas en SerpApi no se busca: las comparten todas las cuentas y también el buscador de referentes. */
export const MINIMO_EN_SERPAPI = 50;
/** Cuánto espera la app. La función contesta antes, con margen para el viaje. */
export const ESPERA_DE_LA_APP_MS = 20_000;

/** La app manda solo el id de la prenda: la foto la busca la función. Lo demás que venga se ignora. */
export interface PedidoDeCalzado {
  id: string;
}

/** Los errores van con un código en el cuerpo; un 404 sin este formato es del propio Supabase: la función no está publicada. */
export type CodigoDeCalzado =
  | 'no_autorizado'
  | 'pedido_invalido'
  | 'no_encontrada' // no existe o es de otra cuenta: no se dice cuál de las dos
  | 'no_se_busca' // no es calzado, no tiene foto o la foto no está en la carpeta de la cuenta
  | 'en_curso' // la está buscando otro pedido
  | 'limite_diario'
  | 'sin_cupo' // quedan pocas búsquedas para todas las cuentas
  | 'no_disponible' // falta el SQL o la clave de SerpApi
  | 'error';

export type RespuestaDeCalzado = { modelo: ModeloEncontrado } | { error: CodigoDeCalzado };

const esUnoDe = <T extends string>(lista: readonly T[], valor: unknown): valor is T => (lista as readonly unknown[]).includes(valor);

/** Lo que vino de la tabla o de la función, si está bien; si no, null. */
export function leerModeloEncontrado(valor: unknown): ModeloEncontrado | null {
  const { resultado, nombre, respuesta } = (valor ?? {}) as Record<keyof ModeloEncontrado, unknown>;
  if (!esUnoDe(RESULTADOS_DE_MODELO, resultado) || (respuesta !== null && !esUnoDe(RESPUESTAS_AL_MODELO, respuesta))) return null;
  if (resultado === 'nada') return nombre === null ? { resultado, nombre, respuesta } : null;
  const entra = typeof nombre === 'string' && nombre.trim() !== '' && nombre.length <= MAX_NOMBRE_DE_MODELO;
  return entra ? { resultado, nombre, respuesta } : null;
}
