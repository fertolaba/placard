import { FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';
import { ReferentesError, type MotivoReferentes } from '../../domain/repositories/ReferenteCatalogRepository';
import type { CodigoError, PedidoReferentes } from '../../server/referentes/contract';

const FUNCION = 'referentes';
/** Para saber si hay internet alcanza con cualquier tabla. */
const TABLA_DE_COMPROBACION = 'referentes_catalogo';
const TIEMPO_COMPROBACION_MS = 8_000;
/** Una función que no existe falla enseguida: si el pedido estuvo más que esto en el aire, se cortó por el camino. */
const FALLA_INMEDIATA_MS = 10_000;

/** Lo que la app pide sola, sin que nadie toque nada. */
const SE_PIDEN_SOLOS: readonly PedidoReferentes['accion'][] = ['looks', 'puede_elegir', 'prendas'];

const MOTIVO_DE_CODIGO: Record<CodigoError, MotivoReferentes> = {
  no_autorizado: 'error',
  pedido_invalido: 'error',
  no_encontrado: 'no-encontrado',
  sin_informacion: 'sin-informacion',
  limite_diario: 'limite-diario',
  foto_desconocida: 'no-encontrado',
  no_disponible: 'no-disponible',
  error: 'error',
};

/** Lo que contesta una función a un pedido que no conoce. */
const FUNCION_VIEJA: CodigoError = 'pedido_invalido';

/** Si la función publicada es anterior a ese pedido. */
export const esFuncionVieja = (error: unknown): boolean => error instanceof ReferentesError && error.message === FUNCION_VIEJA;

/** Lo que puede traer una respuesta, sin confiar en nada. */
export type RespuestaCruda = Partial<
  Record<
    | 'resultados'
    | 'exactos'
    | 'parecidas'
    | 'ficha'
    | 'looks'
    | 'proximoIntento'
    | 'puedeElegir'
    | 'candidatas'
    | 'puedeBuscarMas'
    | 'version'
    | 'prendas',
    unknown
  >
>;

/** La Edge Function `referentes` vista desde la app. Todo lo que falla sale como ReferentesError. */
export class FuncionReferentes {
  private respondio = false; // si ya contestó una vez, existe

  constructor(private readonly client: SupabaseClient) {}

  async invocar(body: PedidoReferentes, timeout: number, signal?: AbortSignal): Promise<RespuestaCruda> {
    siNoSeCancelo(signal); // el cliente no mira si la señal ya venía cortada
    const inicio = Date.now();
    const { data, error } = await this.client.functions.invoke<unknown>(FUNCION, { body, timeout, ...(signal ? { signal } : {}) });
    siNoSeCancelo(signal); // que se corte no dice nada de la función ni de internet
    if (error) throw await this.traducir(error, Date.now() - inicio, body.accion);
    this.respondio = true;
    return typeof data === 'object' && data !== null ? data : {};
  }

  private async traducir(error: unknown, duracion: number, accion: PedidoReferentes['accion']): Promise<ReferentesError> {
    if (error instanceof FunctionsHttpError) {
      const respuesta = error.context as Response;
      const cuerpo = (await respuesta.json().catch(() => null)) as { error?: unknown } | null;
      const motivo = MOTIVO_DE_CODIGO[cuerpo?.error as CodigoError] as MotivoReferentes | undefined;
      if (motivo) {
        // Un tropiezo de lo que se pide solo no cambia qué se le dice a quien busca o abre una ficha.
        if (!SE_PIDEN_SOLOS.includes(accion)) this.respondio = true;
        return new ReferentesError(motivo, cuerpo?.error as CodigoError);
      }
      // Sin nuestro formato contestó Supabase y no la función: con un 404, no está publicada.
      return new ReferentesError(respuesta.status === 404 ? 'no-disponible' : 'error', `La función respondió ${respuesta.status}.`);
    }
    // No hubo respuesta. En la web también pasa cuando la función no existe: el navegador corta antes, por CORS.
    if (!(await this.hayInternet())) return new ReferentesError('sin-conexion');
    // Con la ropa de una foto no se adivina: una falla de red dejaría sin el botón hasta reabrir la app. Y a esa altura la función
    // existe, porque el referente lo guardó ella.
    const existe = this.respondio || duracion > FALLA_INMEDIATA_MS || accion === 'prendas';
    return new ReferentesError(existe ? 'error' : 'no-disponible');
  }

  /** Una lectura mínima: cualquier respuesta de Supabase, incluso "no existe la tabla", quiere decir que hay internet. */
  private async hayInternet(): Promise<boolean> {
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), TIEMPO_COMPROBACION_MS);
    try {
      const { status } = await this.client.from(TABLA_DE_COMPROBACION).select('wikidata_id').limit(1).abortSignal(corte.signal).retry(false);
      return status !== 0;
    } finally {
      clearTimeout(reloj);
    }
  }
}

function siNoSeCancelo(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new ReferentesError('error', 'Se canceló la búsqueda.');
}
