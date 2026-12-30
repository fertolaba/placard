import type { SupabaseClient } from '@supabase/supabase-js';
import { esIdDeWikidata, type LookReferente, type Referente, type ResultadoReferente } from '../../domain/entities/Referente';
import type { CurrentUserId } from '../../domain/repositories/AuthRepository';
import {
  ReferentesError,
  type BusquedaDeReferentes,
  type LooksDeReferente,
  type ReferenteCatalogRepository,
} from '../../domain/repositories/ReferenteCatalogRepository';
import type { SessionCache } from '../../domain/services/SessionCache';
import { COLUMNAS_DE_FICHA } from '../../server/referentes/columnas';
import { fromFilaReferente, fromLooks, fromResultadoReferente } from '../mappers/referenteMapper';
import { esFuncionVieja, FuncionReferentes, type RespuestaCruda } from '../supabase/FuncionReferentes';
import { aReferentesError, cuentaConSesion } from './referentesError';

const CATALOGO = 'referentes_catalogo';
const MIS_REFERENTES = 'user_referentes';
const FOTOS_OCULTAS = 'user_referente_fotos_ocultas';

const TIEMPO_BUSCAR_MS = 30_000;
const TIEMPO_FICHA_MS = 58_000; // armarla con la IA puede tardar; iOS corta a los 60
const TIEMPO_LOOKS_MS = 58_000; // lo mismo: hay que buscar las fotos y elegirlas

/** Qué deja de verse si no se corrió cada migración. */
const SIN_MIGRACION = {
  '20261228000000_referentes.sql': 'Faltan las tablas del buscador en Supabase: Inspiración funciona igual, con los referentes de siempre.',
  '20261228020000_referentes_looks_web.sql': 'Falta dónde guardar los looks en Supabase: la ficha funciona igual, sin esas fotos.',
};

/**
 * El buscador de referentes: la Edge Function `referentes` busca y arma las fichas, que quedan en referentes_catalogo
 * (compartida). user_referentes dice cuáles sumó cada cuenta y user_referente_fotos_ocultas, qué looks ocultó: las dos con
 * RLS por user_id. Todo lo que falla sale como ReferentesError. Si faltan las tablas, "mis referentes" es una lista vacía
 * e Inspiración sigue como siempre.
 *
 * Las fichas y los looks ya vistos quedan en memoria: volver a abrir una ficha no los pide de nuevo. Se olvidan al
 * cerrar sesión.
 */
export class SupabaseReferenteCatalogRepository implements ReferenteCatalogRepository, SessionCache {
  private readonly fichas = new Map<string, Referente>();
  private readonly pedidas = new Map<string, Promise<Referente>>(); // fichas en camino: dos pedidos iguales son uno solo
  private readonly looks = new Map<string, LookReferente[]>(); // solo los completos: los demás se vuelven a mirar
  private readonly looksPedidos = new Map<string, Promise<LooksDeReferente>>();
  private readonly completando = new Map<string, Promise<void>>(); // los incompletos que se están terminando de buscar
  // Con estos dos la función sabe cuál es la búsqueda anterior de este teléfono, y la corta.
  private readonly buscador = alAzar();
  private turno = 0;
  private sesion = 0; // sube con cada clear(): lo que llega de una sesión anterior no se muestra
  private readonly avisadas = new Set<string>(); // las migraciones que ya se avisó que faltan
  private readonly funcion: FuncionReferentes;

  constructor(
    private readonly client: SupabaseClient,
    private readonly currentUserId: CurrentUserId,
  ) {
    this.funcion = new FuncionReferentes(client);
  }

  clear(): void {
    this.sesion += 1;
    this.fichas.clear();
    this.pedidas.clear();
    this.looks.clear();
    this.looksPedidos.clear();
    this.completando.clear();
    this.avisadas.clear();
  }

  async buscar(texto: string, signal?: AbortSignal): Promise<BusquedaDeReferentes> {
    this.turno += 1;
    const pedido = { accion: 'buscar', texto, sesion: this.buscador, turno: this.turno } as const;
    const { resultados, exactos, parecidas } = await this.funcion.invocar(pedido, TIEMPO_BUSCAR_MS, signal);
    // Una función publicada antes de estos cambios no dice cuáles son exactos ni si son parecidas.
    return {
      resultados: aResultados(resultados),
      exactos: Array.isArray(exactos) ? exactos.filter(esIdDeWikidata) : [],
      parecidas: parecidas === true,
    };
  }

  async getFicha(id: string): Promise<Referente> {
    return this.fichas.get(id) ?? unaSolaVez(this.pedidas, id, () => this.pedirFicha(id));
  }

  async getLooks(id: string): Promise<LooksDeReferente> {
    const looks = this.looks.get(id);
    return looks ? { looks, ficha: null, proximoIntento: null } : unaSolaVez(this.looksPedidos, id, () => this.pedirLooks(id));
  }

  async getLooksOcultos(id: string): Promise<ReadonlySet<string>> {
    const { sesion } = this;
    const userId = await cuentaConSesion(this.currentUserId);
    const respuesta = await this.client.from(FOTOS_OCULTAS).select('foto_url').eq('user_id', userId).eq('referente_id', id);
    if (respuesta.error) {
      const error = aReferentesError(respuesta);
      if (error.motivo !== 'no-disponible') throw error;
      this.avisarQueFalta('20261228020000_referentes_looks_web.sql', respuesta.error.code);
      return new Set();
    }
    if (sesion !== this.sesion || (await this.currentUserId().catch(() => null)) !== userId) return new Set(); // son de otra cuenta
    return new Set(((respuesta.data ?? []) as { foto_url: string }[]).map(({ foto_url }) => foto_url));
  }

  async ocultarLook(id: string, url: string): Promise<void> {
    // Si la cuenta cambia a mitad de camino, RLS rechaza la fila: nunca queda oculta para quien no la tocó.
    const userId = await cuentaConSesion(this.currentUserId);
    const respuesta = await this.client
      .from(FOTOS_OCULTAS)
      .upsert({ user_id: userId, referente_id: id, foto_url: url }, { onConflict: 'user_id,referente_id,foto_url', ignoreDuplicates: true });
    if (respuesta.error) throw aReferentesError(respuesta);
  }

  async getMisReferentes(): Promise<Referente[]> {
    const { sesion } = this;
    const userId = await cuentaConSesion(this.currentUserId);
    const respuesta = await this.client
      .from(MIS_REFERENTES)
      .select(`created_at, ficha:${CATALOGO}(${COLUMNAS_DE_FICHA})`)
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (respuesta.error) {
      const error = aReferentesError(respuesta);
      if (error.motivo !== 'no-disponible') throw error;
      this.avisarQueFalta('20261228000000_referentes.sql', respuesta.error.code);
      return [];
    }
    if (sesion !== this.sesion) return []; // se cerró la sesión mientras se leía
    const filas = (respuesta.data ?? []) as unknown as { ficha: unknown }[];
    const referentes = filas.flatMap(({ ficha }) => fromFilaReferente(ficha) ?? []);
    referentes.forEach((referente) => this.fichas.set(referente.id, referente));
    return referentes;
  }

  async agregar(id: string): Promise<Referente[]> {
    const userId = await cuentaConSesion(this.currentUserId);
    const respuesta = await this.client
      .from(MIS_REFERENTES)
      .upsert({ user_id: userId, wikidata_id: id }, { onConflict: 'user_id,wikidata_id', ignoreDuplicates: true });
    if (respuesta.error) throw aReferentesError(respuesta);
    return this.getMisReferentes();
  }

  async quitar(id: string): Promise<Referente[]> {
    const userId = await cuentaConSesion(this.currentUserId);
    const respuesta = await this.client.from(MIS_REFERENTES).delete().eq('user_id', userId).eq('wikidata_id', id);
    if (respuesta.error) throw aReferentesError(respuesta);
    return this.getMisReferentes();
  }

  private async pedirFicha(id: string): Promise<Referente> {
    const { sesion } = this;
    const { ficha } = await this.funcion.invocar({ accion: 'ficha', id }, TIEMPO_FICHA_MS);
    const referente = fromFilaReferente(ficha);
    if (!referente) throw new ReferentesError('error', 'La ficha llegó incompleta.');
    if (sesion === this.sesion) this.fichas.set(id, referente);
    return referente;
  }

  /**
   * Primero mira la tabla, que es rápido. A la función se la espera solo si no hay ninguno. Que no haya de verdad lo dicen la
   * tabla o la función: si no se pudo saber, se puede reintentar ya.
   */
  private async pedirLooks(id: string): Promise<LooksDeReferente> {
    const { sesion } = this;
    await this.pedidas.get(id)?.catch(() => undefined); // si la ficha está en camino, sus looks se guardan con ella
    const columnas = `${COLUMNAS_DE_FICHA}, looks_web, looks_web_proximo_intento`;
    const respuesta = await this.client.from(CATALOGO).select(columnas).eq('wikidata_id', id).maybeSingle();
    if (respuesta.error) {
      const error = aReferentesError(respuesta);
      if (error.motivo !== 'no-disponible') throw error;
      this.avisarQueFalta('20261228020000_referentes_looks_web.sql', respuesta.error.code);
      return { looks: [], ficha: null, proximoIntento: new Date() };
    }
    const fila = respuesta.data as { looks_web?: unknown; looks_web_proximo_intento?: unknown } | null;
    if (!fila) return { looks: [], ficha: null, proximoIntento: new Date() }; // todavía no tiene ficha
    const yaHay = fila.looks_web !== null && fila.looks_web !== undefined;
    const llegaron = yaHay
      ? { looks: fila.looks_web, ficha: fila, proximoIntento: fila.looks_web_proximo_intento }
      : await this.elegirLooks(id);
    const looks = fromLooks(llegaron.looks);
    const proximoIntento = cuandoReintentar(llegaron.proximoIntento, looks);
    if (sesion === this.sesion) {
      if (proximoIntento === null) this.looks.set(id, looks);
      else if (yaHay && proximoIntento.getTime() <= Date.now()) this.completar(id);
    }
    return { looks, ficha: this.siCambio(llegaron.ficha, sesion), proximoIntento };
  }

  /** Le pide a la función que busque lo que falta, sin hacer esperar a quien ya ve los que hay. Si falla, se prueba otra vez. */
  private completar(id: string): void {
    void unaSolaVez(this.completando, id, () =>
      this.funcion.invocar({ accion: 'looks', id }, TIEMPO_LOOKS_MS).then(
        () => undefined,
        () => undefined,
      ),
    );
  }

  private async elegirLooks(id: string): Promise<Pick<RespuestaCruda, 'looks' | 'ficha' | 'proximoIntento'>> {
    try {
      return await this.funcion.invocar({ accion: 'looks', id }, TIEMPO_LOOKS_MS);
    } catch (error) {
      // La función publicada es anterior a los looks: no entiende el pedido. Es lo mismo que si no estuviera.
      const sinLooks = error instanceof ReferentesError && (error.motivo === 'no-disponible' || esFuncionVieja(error));
      if (sinLooks) return {};
      throw error;
    }
  }

  /** La ficha de esa fila si no es igual a la última que se devolvió; desde ahora, la última es esta. */
  private siCambio(fila: unknown, sesion: number): Referente | null {
    const ficha = fromFilaReferente(fila);
    if (!ficha || JSON.stringify(ficha) === JSON.stringify(this.fichas.get(ficha.id))) return null;
    if (sesion === this.sesion) this.fichas.set(ficha.id, ficha);
    return ficha;
  }

  private avisarQueFalta(migracion: keyof typeof SIN_MIGRACION, code: string | undefined): void {
    if (this.avisadas.has(migracion)) return;
    this.avisadas.add(migracion);
    console.warn(`[referentes] ${SIN_MIGRACION[migracion]} Corré la migración ${migracion} en el SQL Editor.`, code ?? 'sin código');
  }
}

function aResultados(lista: unknown): ResultadoReferente[] {
  if (!Array.isArray(lista)) throw new ReferentesError('error', 'La función contestó algo que no se entiende.');
  return lista.flatMap((raw) => fromResultadoReferente(raw) ?? []);
}

/** null = están todos. Una función anterior no manda la fecha: con fotos son todas; sin fotos, no se sabe si falló. */
function cuandoReintentar(proximoIntento: unknown, looks: readonly LookReferente[]): Date | null {
  if (proximoIntento === null) return null;
  const fecha = new Date(typeof proximoIntento === 'string' ? proximoIntento : NaN);
  if (!Number.isNaN(fecha.getTime())) return fecha;
  return looks.length > 0 ? null : new Date();
}

/** Alcanza con que no se repita entre los teléfonos de una misma cuenta: no protege nada. */
const alAzar = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

/** Si `id` ya se está pidiendo, devuelve ese mismo pedido; si no, lo empieza. */
function unaSolaVez<T>(enCamino: Map<string, Promise<T>>, id: string, pedir: () => Promise<T>): Promise<T> {
  const previo = enCamino.get(id);
  if (previo) return previo;
  const pedido = pedir().finally(() => {
    if (enCamino.get(id) === pedido) enCamino.delete(id);
  });
  enCamino.set(id, pedido);
  return pedido;
}
