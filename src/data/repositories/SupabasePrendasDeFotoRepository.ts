import type { SupabaseClient } from '@supabase/supabase-js';
import type { PrendaDeFoto } from '../../domain/entities/PrendaDeFoto';
import type { CurrentUserId } from '../../domain/repositories/AuthRepository';
import type { PrendasDeFotoRepository, PrendasPorFoto } from '../../domain/repositories/PrendasDeFotoRepository';
import { ReferentesError } from '../../domain/repositories/ReferenteCatalogRepository';
import { leerPrendasGuardadas } from '../../domain/services/prendasDeFoto';
import type { SessionCache } from '../../domain/services/SessionCache';
import type { FilaPrendasDeFoto } from '../../server/referentes/contract';
import { esFuncionVieja, FuncionReferentes } from '../supabase/FuncionReferentes';
import { aReferentesError, cuentaConSesion } from './referentesError';

const PRENDAS_DE_FOTO = 'referente_fotos_prendas';
/** Lo mira la IA en el momento y puede tardar; iOS corta a los 60. */
const TIEMPO_MIRAR_MS = 58_000;

/**
 * Qué lleva puesto la persona en cada foto de un referente. La tabla referente_fotos_prendas es compartida: cualquier cuenta
 * con sesión la lee y solo la escribe la Edge Function `referentes`. De la foto la app manda solo el id. Todo lo que falla sale
 * como ReferentesError.
 */
export class SupabasePrendasDeFotoRepository implements PrendasDeFotoRepository, SessionCache {
  private readonly funcion: FuncionReferentes;
  private avisado = false;

  constructor(
    private readonly client: SupabaseClient,
    private readonly currentUserId: CurrentUserId,
  ) {
    this.funcion = new FuncionReferentes(client);
  }

  /** Lo analizado es igual para todas las cuentas: de una sesión a otra solo se olvida que ya se avisó. */
  clear(): void {
    this.avisado = false;
  }

  async getAnalizadas(referenteId: string): Promise<PrendasPorFoto | null> {
    const userId = await cuentaConSesion(this.currentUserId);
    const respuesta = await this.client.from(PRENDAS_DE_FOTO).select('foto_id, prendas').eq('wikidata_id', referenteId);
    if (respuesta.error) {
      const error = aReferentesError(respuesta);
      if (error.motivo !== 'no-disponible') throw error;
      // Sin sesión tampoco hay permiso para leerla: que se haya cerrado por el camino no quiere decir que falte el SQL.
      if (!(await this.sigueLaCuenta(userId))) throw new ReferentesError('error', 'La sesión cambió mientras se leían las prendas.');
      this.avisarQueFalta(respuesta.error.code);
      return null;
    }
    const filas = (respuesta.data ?? []) as Pick<FilaPrendasDeFoto, 'foto_id' | 'prendas'>[];
    return new Map(
      filas.flatMap(({ foto_id, prendas }) => {
        const leidas = leerPrendasGuardadas(prendas);
        return leidas ? [[foto_id, leidas] as const] : []; // una fila dañada no rompe las demás
      }),
    );
  }

  async mirar(referenteId: string, fotoId: string): Promise<readonly PrendaDeFoto[]> {
    await cuentaConSesion(this.currentUserId);
    const { prendas } = await this.funcion.invocar({ accion: 'prendas', id: referenteId, foto: fotoId }, TIEMPO_MIRAR_MS).catch((error: unknown) => {
      throw esFuncionVieja(error) ? new ReferentesError('no-disponible', 'La función publicada no conoce este pedido.') : error;
    });
    const leidas = leerPrendasGuardadas(prendas); // vacía es una respuesta: en la foto no se distingue la ropa
    if (!leidas) throw new ReferentesError('error', 'La función contestó algo que no se entiende.');
    return leidas;
  }

  private async sigueLaCuenta(userId: string): Promise<boolean> {
    return (await this.currentUserId().catch(() => null)) === userId;
  }

  private avisarQueFalta(code: string | undefined): void {
    if (this.avisado) return;
    this.avisado = true;
    console.warn(
      '[referentes] Falta dónde guardar las prendas de cada foto en Supabase: las fotos se abren igual, sin "Recreá este look". ' +
        'Corré la migración 20261230000000_referentes_prendas_de_fotos.sql en el SQL Editor.',
      code ?? 'sin código',
    );
  }
}
