import { FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';
import type { ModeloEncontrado, RespuestaAlModelo } from '../../domain/entities/ModeloDeCalzado';
import type { CurrentUserId } from '../../domain/repositories/AuthRepository';
import { ModeloError, type ModeloDeCalzadoRepository, type MotivoSinModelo } from '../../domain/repositories/ModeloDeCalzadoRepository';
import {
  ESPERA_DE_LA_APP_MS,
  leerModeloEncontrado,
  type CodigoDeCalzado,
  type PedidoDeCalzado,
} from '../../server/calzado/contract';

const FUNCION = 'reconocer-calzado';
const TABLA = 'calzado_modelos';
const MIGRACION = '20261231010000_calzado_modelos.sql';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Falta la tabla, una columna o el permiso: la migración todavía no se corrió. */
const CODIGOS_SIN_MIGRACION = ['42P01', '42703', '42501', 'PGRST204', 'PGRST205'];

/** Los que no están son una falla cualquiera: 'error'. */
const MOTIVO_DE_CODIGO: Partial<Record<CodigoDeCalzado, MotivoSinModelo>> = {
  limite_diario: 'limite',
  sin_cupo: 'limite',
  no_disponible: 'no-disponible',
};

/**
 * El modelo de cada calzado. La tabla calzado_modelos se lee directo (RLS deja ver solo lo de la cuenta) y la completa la Edge Function
 * `reconocer-calzado`, a la que se le manda solo el id de la prenda. Todo lo que falla sale como ModeloError.
 */
export class SupabaseModeloDeCalzadoRepository implements ModeloDeCalzadoRepository {
  private avisado = false;

  constructor(
    private readonly client: SupabaseClient,
    private readonly currentUserId: CurrentUserId,
  ) {}

  async get(garmentId: string): Promise<ModeloEncontrado | null> {
    if (!UUID.test(garmentId)) return null; // un id que no es de la tabla de prendas
    const userId = await this.cuenta();
    const { data, error } = await this.client
      .from(TABLA)
      .select('resultado, nombre, respuesta')
      .eq('garment_id', garmentId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw this.deLaTabla(error);
    return data ? loQueVino(data) : null;
  }

  async buscar(garmentId: string): Promise<ModeloEncontrado> {
    await this.cuenta();
    const body: PedidoDeCalzado = { id: garmentId };
    const { data, error } = await this.client.functions.invoke<unknown>(FUNCION, { body, timeout: ESPERA_DE_LA_APP_MS });
    if (error) throw await this.deLaFuncion(error);
    return loQueVino((data as { modelo?: unknown } | null)?.modelo);
  }

  async responder(garmentId: string, respuesta: RespuestaAlModelo): Promise<void> {
    const userId = await this.cuenta();
    const { error } = await this.client.from(TABLA).update({ respuesta }).eq('garment_id', garmentId).eq('user_id', userId);
    if (error) throw this.deLaTabla(error);
  }

  private async cuenta(): Promise<string> {
    try {
      return await this.currentUserId();
    } catch {
      throw new ModeloError('error');
    }
  }

  private deLaTabla({ code }: { code?: string }): ModeloError {
    if (!CODIGOS_SIN_MIGRACION.includes(code ?? '')) return new ModeloError('error');
    return this.noDisponible(`Falta la tabla ${TABLA}. Corré la migración ${MIGRACION} en el SQL Editor.`);
  }

  private async deLaFuncion(error: unknown): Promise<ModeloError> {
    // Sin respuesta: no hay internet, se cortó o tardó demasiado.
    if (!(error instanceof FunctionsHttpError)) return new ModeloError('error');
    const respuesta = error.context as Response;
    const cuerpo = (await respuesta.json().catch(() => null)) as { error?: unknown } | null;
    // La función nunca contesta un 404: es de Supabase, que no la encontró.
    if (respuesta.status === 404) return this.noDisponible(`Falta publicar la función ${FUNCION}.`);
    const motivo = MOTIVO_DE_CODIGO[cuerpo?.error as CodigoDeCalzado] ?? 'error';
    if (motivo !== 'no-disponible') return new ModeloError(motivo);
    return this.noDisponible(`A la función ${FUNCION} le falta el secreto SERPAPI_KEY o la migración ${MIGRACION}.`);
  }

  private noDisponible(queFalta: string): ModeloError {
    if (!this.avisado) {
      this.avisado = true;
      console.warn(`[calzado] No se puede buscar el modelo exacto; lo demás funciona igual. ${queFalta}`);
    }
    return new ModeloError('no-disponible');
  }
}

function loQueVino(valor: unknown): ModeloEncontrado {
  const modelo = leerModeloEncontrado(valor);
  if (!modelo) throw new ModeloError('error');
  return modelo;
}
