import type { SupabaseClient } from '@supabase/supabase-js';
import type { CandidatasDeReferente, VersionReferente } from '../../domain/entities/VersionReferente';
import type { CurrentUserId } from '../../domain/repositories/AuthRepository';
import { ReferentesError } from '../../domain/repositories/ReferenteCatalogRepository';
import type { VersionesReferenteRepository } from '../../domain/repositories/VersionesReferenteRepository';
import type { SessionCache } from '../../domain/services/SessionCache';
import { COLUMNAS_DE_VERSION } from '../../server/referentes/columnas';
import { fromCandidatas, fromFilaVersion } from '../mappers/referenteMapper';
import { FuncionReferentes, type RespuestaCruda } from '../supabase/FuncionReferentes';
import { aReferentesError, cuentaConSesion } from './referentesError';

const VERSIONES = 'user_referente_versiones';

const TIEMPO_PUEDE_ELEGIR_MS = 30_000;
/** Buscar fotos o armar la versión con la IA puede tardar; iOS corta a los 60. */
const TIEMPO_LARGO_MS = 58_000;

/**
 * Las versiones personales de los referentes. La tabla user_referente_versiones tiene RLS por user_id: la app lee y borra
 * las suyas, y nada más. Las escribe la Edge Function `referentes`, que es la que sabe qué fotos son candidatas: de cada
 * una la app manda solo el id. Todo lo que falla sale como ReferentesError.
 */
export class SupabaseVersionesReferenteRepository implements VersionesReferenteRepository, SessionCache {
  private readonly funcion: FuncionReferentes;
  private sesion = 0; // sube con cada clear(): lo que llega de una sesión anterior no se muestra
  private sabeArmar = false; // solo se recuerda el sí: el SQL o la función pueden llegar después
  private avisado = false;

  constructor(
    private readonly client: SupabaseClient,
    private readonly currentUserId: CurrentUserId,
  ) {
    this.funcion = new FuncionReferentes(client);
  }

  clear(): void {
    this.sesion += 1;
    this.sabeArmar = false;
    this.avisado = false;
  }

  async getVersiones(): Promise<VersionReferente[] | null> {
    const userId = await cuentaConSesion(this.currentUserId);
    const { sesion } = this; // después de saber quién es: al entrar con otra cuenta, clear() puede llegar más tarde que la pantalla
    const respuesta = await this.client.from(VERSIONES).select(COLUMNAS_DE_VERSION).eq('user_id', userId);
    if (respuesta.error) {
      const error = aReferentesError(respuesta);
      if (error.motivo !== 'no-disponible') throw error;
      this.avisarQueFalta(respuesta.error.code);
      return null;
    }
    // Son de otra cuenta. Una lista vacía diría que esta no armó ninguna.
    if (!(await this.sigueLaCuenta(userId, sesion))) throw new ReferentesError('error', 'La sesión cambió mientras se leían las versiones.');
    return ((respuesta.data ?? []) as unknown[]).flatMap((fila) => fromFilaVersion(fila) ?? []);
  }

  async sePuedeElegir(): Promise<boolean> {
    if (this.sabeArmar) return true;
    const { sesion } = this;
    try {
      const { puedeElegir } = await this.funcion.invocar({ accion: 'puede_elegir' }, TIEMPO_PUEDE_ELEGIR_MS);
      if (sesion === this.sesion) this.sabeArmar = puedeElegir === true;
      return puedeElegir === true;
    } catch {
      return false; // también si la función publicada es anterior y no conoce el pedido
    }
  }

  async getCandidatas(id: string): Promise<CandidatasDeReferente> {
    return aCandidatas(await this.funcion.invocar({ accion: 'candidatas', id }, TIEMPO_LARGO_MS));
  }

  async buscarMas(id: string): Promise<CandidatasDeReferente> {
    return aCandidatas(await this.funcion.invocar({ accion: 'mas_candidatas', id }, TIEMPO_LARGO_MS));
  }

  async armar(id: string, fotos: readonly string[]): Promise<VersionReferente> {
    const { sesion } = this;
    const userId = await cuentaConSesion(this.currentUserId);
    const respuesta = await this.funcion.invocar({ accion: 'version', id, fotos: [...fotos] }, TIEMPO_LARGO_MS);
    // Ya quedó guardada para la cuenta que la pidió; la que está ahora no la tiene que ver.
    if (!(await this.sigueLaCuenta(userId, sesion))) throw new ReferentesError('error', 'La sesión cambió mientras se armaba la versión.');
    const version = fromFilaVersion(respuesta.version);
    if (!version) throw new ReferentesError('error', 'La versión llegó incompleta.');
    return version;
  }

  async volverALaOriginal(id: string): Promise<void> {
    const userId = await cuentaConSesion(this.currentUserId);
    const respuesta = await this.client.from(VERSIONES).delete().eq('user_id', userId).eq('wikidata_id', id);
    if (respuesta.error) throw aReferentesError(respuesta);
  }

  private async sigueLaCuenta(userId: string, sesion: number): Promise<boolean> {
    return (await this.currentUserId().catch(() => null)) === userId && sesion === this.sesion;
  }

  private avisarQueFalta(code: string | undefined): void {
    if (this.avisado) return;
    this.avisado = true;
    console.warn(
      '[referentes] Falta dónde guardar las versiones personales en Supabase: la ficha funciona igual, sin "Elegir fotos". ' +
        'Corré la migración 20261229000000_referentes_versiones.sql en el SQL Editor.',
      code ?? 'sin código',
    );
  }
}

function aCandidatas({ candidatas, puedeBuscarMas }: RespuestaCruda): CandidatasDeReferente {
  if (!Array.isArray(candidatas)) throw new ReferentesError('error', 'La función contestó algo que no se entiende.');
  return { fotos: fromCandidatas(candidatas), puedeBuscarMas: puedeBuscarMas === true };
}
