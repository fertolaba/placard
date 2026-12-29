import { FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';
import type { LookReferente, Referente, ResultadoReferente } from '../../domain/entities/Referente';
import type { CurrentUserId } from '../../domain/repositories/AuthRepository';
import {
  ReferentesError,
  type LooksDeReferente,
  type MotivoReferentes,
  type ReferenteCatalogRepository,
} from '../../domain/repositories/ReferenteCatalogRepository';
import type { SessionCache } from '../../domain/services/SessionCache';
import { COLUMNAS_DE_FICHA } from '../../server/referentes/columnas';
import type { CodigoError, PedidoReferentes } from '../../server/referentes/contract';
import { fromFilaReferente, fromLooks, fromResultadoReferente } from '../mappers/referenteMapper';
import { aReferentesError } from './referentesError';

const FUNCION = 'referentes';
const CATALOGO = 'referentes_catalogo';
const MIS_REFERENTES = 'user_referentes';
const FOTOS_OCULTAS = 'user_referente_fotos_ocultas';

const TIEMPO_BUSCAR_MS = 30_000;
const TIEMPO_FICHA_MS = 58_000; // armarla con la IA puede tardar; iOS corta a los 60
const TIEMPO_LOOKS_MS = 58_000; // lo mismo: hay que buscar las fotos y elegirlas
const TIEMPO_COMPROBACION_MS = 8_000;
/** Una función que no existe falla enseguida: si el pedido estuvo más que esto en el aire, se cortó por el camino. */
const FALLA_INMEDIATA_MS = 10_000;

const MOTIVO_DE_CODIGO: Record<CodigoError, MotivoReferentes> = {
  no_autorizado: 'error',
  pedido_invalido: 'error',
  no_encontrado: 'no-encontrado',
  sin_informacion: 'sin-informacion',
  limite_diario: 'limite-diario',
  no_disponible: 'no-disponible',
  error: 'error',
};

/** Lo que contesta una función a un pedido que no conoce. */
const FUNCION_VIEJA: CodigoError = 'pedido_invalido';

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
  private readonly looks = new Map<string, LookReferente[]>(); // solo los definitivos: los demás se vuelven a mirar
  private readonly looksPedidos = new Map<string, Promise<LooksDeReferente>>();
  private sesion = 0; // sube con cada clear(): lo que llega de una sesión anterior no se muestra
  private funcionRespondio = false; // si ya contestó una vez, existe
  private readonly avisadas = new Set<string>(); // las migraciones que ya se avisó que faltan

  constructor(
    private readonly client: SupabaseClient,
    private readonly currentUserId: CurrentUserId,
  ) {}

  clear(): void {
    this.sesion += 1;
    this.fichas.clear();
    this.pedidas.clear();
    this.looks.clear();
    this.looksPedidos.clear();
    this.avisadas.clear();
  }

  async buscar(texto: string): Promise<ResultadoReferente[]> {
    const { resultados } = await this.invocar({ accion: 'buscar', texto }, TIEMPO_BUSCAR_MS);
    if (!Array.isArray(resultados)) throw new ReferentesError('error', 'La función contestó algo que no se entiende.');
    return resultados.flatMap((raw) => fromResultadoReferente(raw) ?? []);
  }

  async getFicha(id: string): Promise<Referente> {
    return this.fichas.get(id) ?? unaSolaVez(this.pedidas, id, () => this.pedirFicha(id));
  }

  async getLooks(id: string): Promise<LooksDeReferente> {
    const looks = this.looks.get(id);
    return looks ? { looks, ficha: null } : unaSolaVez(this.looksPedidos, id, () => this.pedirLooks(id));
  }

  async getLooksOcultos(id: string): Promise<ReadonlySet<string>> {
    const { sesion } = this;
    const userId = await this.cuenta();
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
    const userId = await this.cuenta();
    const respuesta = await this.client
      .from(FOTOS_OCULTAS)
      .upsert({ user_id: userId, referente_id: id, foto_url: url }, { onConflict: 'user_id,referente_id,foto_url', ignoreDuplicates: true });
    if (respuesta.error) throw aReferentesError(respuesta);
  }

  async getMisReferentes(): Promise<Referente[]> {
    const { sesion } = this;
    const userId = await this.cuenta();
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
    const userId = await this.cuenta();
    const respuesta = await this.client
      .from(MIS_REFERENTES)
      .upsert({ user_id: userId, wikidata_id: id }, { onConflict: 'user_id,wikidata_id', ignoreDuplicates: true });
    if (respuesta.error) throw aReferentesError(respuesta);
    return this.getMisReferentes();
  }

  async quitar(id: string): Promise<Referente[]> {
    const userId = await this.cuenta();
    const respuesta = await this.client.from(MIS_REFERENTES).delete().eq('user_id', userId).eq('wikidata_id', id);
    if (respuesta.error) throw aReferentesError(respuesta);
    return this.getMisReferentes();
  }

  private async cuenta(): Promise<string> {
    try {
      return await this.currentUserId();
    } catch {
      throw new ReferentesError('error', 'No hay una sesión iniciada.');
    }
  }

  private async pedirFicha(id: string): Promise<Referente> {
    const { sesion } = this;
    const { ficha } = await this.invocar({ accion: 'ficha', id }, TIEMPO_FICHA_MS);
    const referente = fromFilaReferente(ficha);
    if (!referente) throw new ReferentesError('error', 'La ficha llegó incompleta.');
    if (sesion === this.sesion) this.fichas.set(id, referente);
    return referente;
  }

  /** Primero mira la tabla, que es rápido. A la función solo se la llama si todavía no se buscaron. */
  private async pedirLooks(id: string): Promise<LooksDeReferente> {
    const { sesion } = this;
    await this.pedidas.get(id)?.catch(() => undefined); // si la ficha está en camino, sus looks se guardan con ella
    const columnas = `${COLUMNAS_DE_FICHA}, looks_web`;
    const respuesta = await this.client.from(CATALOGO).select(columnas).eq('wikidata_id', id).maybeSingle();
    if (respuesta.error) {
      const error = aReferentesError(respuesta);
      if (error.motivo !== 'no-disponible') throw error;
      this.avisarQueFalta('20261228020000_referentes_looks_web.sql', respuesta.error.code);
      return { looks: [], ficha: null };
    }
    const fila = respuesta.data as { looks_web?: unknown } | null;
    if (!fila) return { looks: [], ficha: null }; // todavía no tiene ficha
    const yaSeBuscaron = fila.looks_web !== null && fila.looks_web !== undefined;
    const llegaron = yaSeBuscaron ? { looks: fila.looks_web, ficha: fila } : await this.elegirLooks(id);
    const looks = fromLooks(llegaron.looks);
    // Una lista vacía de la función también puede ser que hoy no pudo: no se recuerda.
    if ((yaSeBuscaron || looks.length > 0) && sesion === this.sesion) this.looks.set(id, looks);
    return { looks, ficha: this.siCambio(llegaron.ficha, sesion) };
  }

  private async elegirLooks(id: string): Promise<{ looks?: unknown; ficha?: unknown }> {
    try {
      return await this.invocar({ accion: 'looks', id }, TIEMPO_LOOKS_MS);
    } catch (error) {
      // La función publicada es anterior a los looks: no entiende el pedido. Es lo mismo que si no estuviera.
      const sinLooks = error instanceof ReferentesError && (error.motivo === 'no-disponible' || error.message === FUNCION_VIEJA);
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

  private async invocar(body: PedidoReferentes, timeout: number): Promise<{ resultados?: unknown; ficha?: unknown; looks?: unknown }> {
    const inicio = Date.now();
    const { data, error } = await this.client.functions.invoke<unknown>(FUNCION, { body, timeout });
    if (error) throw await this.traducir(error, Date.now() - inicio, body.accion);
    this.funcionRespondio = true;
    return typeof data === 'object' && data !== null ? data : {};
  }

  private async traducir(error: unknown, duracion: number, accion: PedidoReferentes['accion']): Promise<ReferentesError> {
    if (error instanceof FunctionsHttpError) {
      const respuesta = error.context as Response;
      const cuerpo = (await respuesta.json().catch(() => null)) as { error?: unknown } | null;
      const motivo = MOTIVO_DE_CODIGO[cuerpo?.error as CodigoError] as MotivoReferentes | undefined;
      if (motivo) {
        // Un tropiezo de los looks, que se piden solos, no cambia qué se le dice a quien busca o abre una ficha.
        if (accion !== 'looks') this.funcionRespondio = true;
        return new ReferentesError(motivo, cuerpo?.error as CodigoError);
      }
      // Sin nuestro formato contestó Supabase y no la función: con un 404, no está publicada.
      return new ReferentesError(respuesta.status === 404 ? 'no-disponible' : 'error', `La función respondió ${respuesta.status}.`);
    }
    // No hubo respuesta. En la web también pasa cuando la función no existe: el navegador corta antes, por CORS.
    if (!(await this.hayInternet())) return new ReferentesError('sin-conexion');
    return new ReferentesError(this.funcionRespondio || duracion > FALLA_INMEDIATA_MS ? 'error' : 'no-disponible');
  }

  /** Una lectura mínima: cualquier respuesta de Supabase, incluso "no existe la tabla", quiere decir que hay internet. */
  private async hayInternet(): Promise<boolean> {
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), TIEMPO_COMPROBACION_MS);
    try {
      const { status } = await this.client.from(CATALOGO).select('wikidata_id').limit(1).abortSignal(corte.signal).retry(false);
      return status !== 0;
    } finally {
      clearTimeout(reloj);
    }
  }

  private avisarQueFalta(migracion: keyof typeof SIN_MIGRACION, code: string | undefined): void {
    if (this.avisadas.has(migracion)) return;
    this.avisadas.add(migracion);
    console.warn(`[referentes] ${SIN_MIGRACION[migracion]} Corré la migración ${migracion} en el SQL Editor.`, code ?? 'sin código');
  }
}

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
