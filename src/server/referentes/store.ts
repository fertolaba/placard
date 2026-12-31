/**
 * Las tablas del buscador vistas desde la Edge Function (ver supabase/migrations/20261228000000_referentes.sql y, para los
 * looks, 20261228020000_referentes_looks_web.sql). Las versiones personales son de otra migración más nueva
 * (20261229000000_referentes_versiones.sql) y las prendas de cada foto, de otra (20261230000000_referentes_prendas_de_fotos.sql):
 * nada de lo anterior nombra sus tablas ni sus columnas.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PrendaDeFoto } from '../../domain/entities/PrendaDeFoto';
import type { LookReferente } from '../../domain/entities/Referente';
import { ORIGENES, type OrigenDeFotos } from './busquedasDeLooks';
import { COLUMNAS_DE_FICHA } from './columnas';
import type { CandidataLook, EstiloDeFila, FilaPrendasDeFoto, FilaReferente, FilaVersion } from './contract';
import { SIN_INTENTOS, TODO_FALTA, type ControlDeBusquedas } from './esperas';

/** Cómo terminó una ficha que se le pidió a la IA. 'fallida' (la IA no contestó) es la única que no cuenta en el límite. */
export type CierreDeReserva = 'guardada' | 'sin_informacion' | 'invalida' | 'fallida';

/** Lo que contesta public.reservar_ficha_referente. */
export type Reserva = { estado: 'ok'; id: string } | { estado: 'existe' | 'en_curso' | 'sin_informacion' | 'limite' };

/** Lo que contesta public.reservar_foto_referente. 'lista' = ya la miró la IA: hay que leerla. */
export type ReservaDeFoto = { estado: 'ok'; id: string } | { estado: 'lista' | 'en_curso' | 'limite' };

/** Los looks de una ficha. Las columnas son de otra migración: van aparte para que, sin ella, la ficha ande igual. */
export interface EstadoDeLooks {
  looks: LookReferente[] | null; // null = todavía no hay; [] = se buscaron y ninguna sirve
  /**
   * Desde cuándo se puede probar de nuevo; si es una reserva, los está eligiendo alguien. Con looks quiere decir que están
   * incompletos: se ven, pero falló una parte. null = están todos o, si no hay looks, se pueden buscar ya.
   */
  proximoIntento: Date | null;
}

/** Lo que encontró el buscador para una persona, haya vencido o no, y cómo vienen esas búsquedas. */
export interface CandidatasGuardadas {
  candidatas: CandidataLook[];
  fecha: Date;
  control: ControlDeBusquedas;
}

/** Lo mismo, con lo de las versiones personales. */
export interface FotosGuardadas extends CandidatasGuardadas {
  extra: CandidataLook[] | null; // las de "Buscar más". null = todavía no se pidieron; [] = se pidieron y no había otras
  fechaExtra: Date | null;
  reservadaHasta: Date | null; // las está buscando alguien
}

export interface ReferentesStore {
  /** Falla con StoreError si la tabla todavía no existe. */
  comprobar(): Promise<void>;
  /** Lo mismo con las columnas y la tabla de los looks. */
  comprobarLooks(): Promise<void>;
  getFicha(id: string): Promise<FilaReferente | null>;
  /** En un solo paso: se fija si hace falta pedirle la ficha a la IA y, si el límite lo permite, la reserva. */
  reservar(userId: string, id: string, limite: number): Promise<Reserva>;
  /** Guarda la ficha con sus looks y devuelve la que quedó en la tabla: si otra persona llegó antes, la de ella. */
  guardar(fila: FilaReferente, estado: EstadoDeLooks): Promise<FilaReferente>;
  cerrar(reserva: string, cierre: CierreDeReserva): Promise<void>;
  /** La ficha con sus looks. null = esa persona no tiene ficha. */
  getLooks(id: string): Promise<(EstadoDeLooks & { ficha: FilaReferente }) | null>;
  /**
   * En un solo paso: si faltan o están incompletos, y nadie los reservó ni los cambió desde que se leyeron, los reserva `hasta`
   * ese momento. false = no pudo. Si ya se puede intentar lo mira quien la llama.
   */
  reservarLooks(id: string, leidos: EstadoDeLooks, hasta: Date): Promise<boolean>;
  /**
   * Con la reserva hecha: guarda los looks y, si se rehízo, el estilo. Devuelve la fila como quedó; null = otra persona ya los había completado, y
   * esos no se tocan.
   */
  guardarLooks(id: string, estado: EstadoDeLooks, estilo: EstiloDeFila | null): Promise<FilaReferente | null>;
  /** Suelta la reserva sin cambiar los looks: no se vuelve a probar hasta `proximoIntento`. Los que están completos no se tocan. */
  postergarLooks(id: string, proximoIntento: Date): Promise<void>;
  /** Las fotos que ya se encontraron para esa persona. Si nunca se buscaron, SIN_CANDIDATAS. */
  getCandidatas(id: string): Promise<CandidatasGuardadas>;
  /**
   * Antes de buscar: anota el intento, con las mismas fotos y la misma fecha. En un solo paso, para que de dos a la vez busque
   * uno: false = desde que se leyeron, alguien anotó otro.
   */
  anotarIntento(id: string, leidas: CandidatasGuardadas, nuevo: ControlDeBusquedas): Promise<boolean>;
  guardarCandidatas(id: string, guardadas: CandidatasGuardadas): Promise<void>;

  /** Falla con StoreError si faltan las tablas o las columnas de las versiones personales. */
  comprobarVersiones(): Promise<void>;
  /** Si nunca se buscaron, SIN_FOTOS. */
  getFotosGuardadas(id: string): Promise<FotosGuardadas>;
  /** En un solo paso: si son de antes de `desde` (o no hay) y nadie las está buscando, las reserva `hasta` ese momento. */
  reservarRenovacion(id: string, desde: Date, ahora: Date, hasta: Date): Promise<boolean>;
  /** Lo mismo para las de "Buscar más", si todavía no se pidieron. Es el mismo candado. */
  reservarMasFotos(id: string, ahora: Date, hasta: Date): Promise<boolean>;
  /** Guarda las de "Buscar más" y cómo quedó el control; las demás fotos siguen iguales. */
  guardarMasFotos(id: string, guardadas: CandidatasGuardadas, extra: CandidataLook[], ahora: Date): Promise<void>;
  soltarBusqueda(id: string): Promise<void>;
  /** Anota una versión que se le va a pedir a la IA. null = la cuenta ya gastó las de hoy. */
  reservarVersion(userId: string, id: string, limite: number): Promise<string | null>;
  cerrarVersion(reserva: string, cierre: Exclude<CierreDeReserva, 'sin_informacion'>): Promise<void>;
  /** Reemplaza la que tuviera esa cuenta. */
  guardarVersion(userId: string, version: FilaVersion, ahora: Date): Promise<void>;
  /** Las fotos con las que esa cuenta armó su versión. Sin una, ninguna. */
  getLooksDeVersion(userId: string, id: string): Promise<LookReferente[]>;

  /** Falla con StoreError si faltan las tablas de las prendas de cada foto. */
  comprobarPrendas(): Promise<void>;
  /** Lo que ya se sabe de esa foto; vacía = se miró y no se distingue la ropa. null = todavía no la miró la IA. */
  getPrendas(id: string, fotoId: string): Promise<PrendaDeFoto[] | null>;
  /** En un solo paso: se fija si hace falta pedírsela a la IA y, si el límite lo permite, la reserva. */
  reservarFoto(userId: string, id: string, fotoId: string, limite: number): Promise<ReservaDeFoto>;
  cerrarFoto(reserva: string, cierre: Exclude<CierreDeReserva, 'sin_informacion'>): Promise<void>;
  /** Si esa foto ya estaba, queda la que había. */
  guardarPrendas(fila: FilaPrendasDeFoto): Promise<void>;
}

export class StoreError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'StoreError';
  }
}

/** Falta la tabla, una columna, la función SQL o un permiso: la migración no se corrió. 42xxx vienen de Postgres; PGRST20x, de la API. */
const CODIGOS_SIN_MIGRACION = ['42P01', '42703', '42883', '42501', 'PGRST202', 'PGRST204', 'PGRST205'];

export const faltaLaMigracion = (error: unknown): boolean => error instanceof StoreError && CODIGOS_SIN_MIGRACION.includes(error.code);

const CATALOGO = 'referentes_catalogo';
const GENERACIONES = 'referente_generaciones';
const BUSQUEDAS = 'referente_busquedas_fotos';
const VERSIONES = 'user_referente_versiones';
const VERSIONES_PEDIDAS = 'referente_versiones_pedidas';
const PRENDAS_DE_FOTO = 'referente_fotos_prendas';
const FOTOS_PEDIDAS = 'referente_fotos_pedidas';
const COLUMNAS_DE_LOOKS = 'looks_web, looks_web_proximo_intento';
/** Con esta fecha cuenta como vencida: es la de una fila que todavía no tuvo ninguna foto. */
const NUNCA = new Date(0);
export const SIN_CANDIDATAS: CandidatasGuardadas = { candidatas: [], fecha: NUNCA, control: SIN_INTENTOS };
export const SIN_FOTOS: FotosGuardadas = { ...SIN_CANDIDATAS, extra: null, fechaExtra: null, reservadaHasta: null };
const PROXIMO_INTENTO = 'looks_web_proximo_intento';
const ESTADOS_SIN_RESERVA = ['existe', 'en_curso', 'sin_informacion', 'limite'] as const;
const ESTADOS_SIN_RESERVA_DE_FOTO = ['lista', 'en_curso', 'limite'] as const;

function lanzarSiFallo(error: { code?: string; message?: string } | null): void {
  if (error) throw new StoreError(error.code || 'sin código', error.message ?? '');
}

/** Lo que contestan las funciones SQL que reservan. Nunca se gasta una consulta con una respuesta que no se entiende. */
function leerReserva<E extends string>(data: unknown, estadosSinReserva: readonly E[]): { estado: 'ok'; id: string } | { estado: E } {
  const { estado, reserva } = (data ?? {}) as { estado?: unknown; reserva?: unknown };
  if (estado === 'ok' && typeof reserva === 'string') return { estado, id: reserva };
  const sinReserva = estadosSinReserva.find((conocido) => conocido === estado);
  if (!sinReserva) throw new StoreError('reserva', 'La base contestó una reserva que no se entiende.');
  return { estado: sinReserva };
}

// La columna `candidatas` ------------------------------------------------------------------------------------------------

// Es una lista que solo lee la función, así que el control de las búsquedas va ahí, después de las fotos: { control: {…} }.
// Nadie más conoce esa forma: al leer se separa siempre.

interface ElementoDeControl {
  control: Omit<ControlDeBusquedas, 'proximo'> & { proximo: string | null };
}
type ElementoGuardado = CandidataLook | ElementoDeControl;

/** Una fila de referente_busquedas_fotos. */
export interface FilaDeBusquedas {
  candidatas: ElementoGuardado[];
  created_at: string;
  incompletas_at?: string | null; // solo la escribían las versiones anteriores de la función
}

/**
 * Las funciones anteriores hacían tres búsquedas a la vez: 'web', 'pinterest' e 'instagram'. Si a una fila le quedó faltando
 * alguna, se pide Pinterest desde el principio, y con eso queda al día.
 */
const faltanDeAhora = (faltan: readonly string[]): OrigenDeFotos[] =>
  faltan.every((origen) => (ORIGENES as readonly string[]).includes(origen)) ? (faltan as OrigenDeFotos[]) : TODO_FALTA.faltan;

const esControl = (elemento: ElementoGuardado): elemento is ElementoDeControl => 'control' in elemento;

export const conControl = (candidatas: readonly CandidataLook[], control: ControlDeBusquedas): ElementoGuardado[] => [
  ...candidatas,
  { control: { ...control, proximo: control.proximo && control.proximo.toISOString() } },
];

export function sinControl({ candidatas, created_at, incompletas_at }: FilaDeBusquedas): CandidatasGuardadas {
  const guardado = candidatas.find(esControl)?.control;
  // Las filas más viejas no lo tienen: solo dicen si les faltó alguna búsqueda.
  const deAntes = incompletas_at === created_at ? { ...SIN_INTENTOS, ...TODO_FALTA } : SIN_INTENTOS;
  return {
    candidatas: candidatas.filter((elemento): elemento is CandidataLook => !esControl(elemento)),
    fecha: new Date(created_at),
    control: guardado
      ? { ...guardado, faltan: faltanDeAhora(guardado.faltan), proximo: guardado.proximo === null ? null : new Date(guardado.proximo) }
      : deAntes,
  };
}

/** Lo que contiene la columna mientras nadie anote otro intento. */
const mismoIntento = ({ dia, intentos }: ControlDeBusquedas) => JSON.stringify([{ control: { dia, intentos } }]);
const CUALQUIER_CONTROL = JSON.stringify([{ control: {} }]);

/** `client` usa la clave de servicio: no pasa por RLS y nunca sale de la función. */
export function createReferentesStore(client: SupabaseClient): ReferentesStore {
  async function getFicha(id: string): Promise<FilaReferente | null> {
    const { data, error } = await client.from(CATALOGO).select(COLUMNAS_DE_FICHA).eq('wikidata_id', id).maybeSingle();
    lanzarSiFallo(error);
    return data as FilaReferente | null;
  }

  async function comprobarTabla(tabla: string, columnas: string): Promise<void> {
    const { error } = await client.from(tabla).select(columnas).limit(1);
    lanzarSiFallo(error);
  }

  /** Sin fila no hay qué reservar ni dónde anotar: se crea una vacía y ya vencida. Si alguien la creó antes, queda la de él. */
  async function crearVacia(id: string): Promise<void> {
    const vacia = { wikidata_id: id, candidatas: [], created_at: NUNCA.toISOString() };
    const { error } = await client.from(BUSQUEDAS).upsert(vacia, { onConflict: 'wikidata_id', ignoreDuplicates: true });
    lanzarSiFallo(error);
  }

  const conReserva = (id: string, hasta: Date) =>
    client.from(BUSQUEDAS).update({ reservada_hasta: hasta.toISOString() }).eq('wikidata_id', id);
  type UpdateDeReserva = ReturnType<typeof conReserva>;

  /**
   * Un update con esa condición y la de que nadie la tenga reservada: como en reservarLooks, gana uno solo. Que esté libre o que
   * haya vencido se prueba por separado y no con un `or`: antes de PostgREST 14.4, un update con `or` que devuelve la fila falla.
   */
  async function reservarBusqueda(id: string, ahora: Date, hasta: Date, siCumple: (update: UpdateDeReserva) => UpdateDeReserva): Promise<boolean> {
    const libre = (update: UpdateDeReserva) => update.is('reservada_hasta', null);
    const vencida = (update: UpdateDeReserva) => update.lte('reservada_hasta', ahora.toISOString());
    for (const sinReserva of [libre, vencida]) {
      const { data, error } = await sinReserva(siCumple(conReserva(id, hasta))).select('wikidata_id');
      lanzarSiFallo(error);
      if ((data ?? []).length > 0) return true;
    }
    return false;
  }

  return {
    getFicha,

    comprobar: () => comprobarTabla(CATALOGO, 'wikidata_id'),

    async comprobarLooks() {
      await Promise.all([comprobarTabla(CATALOGO, COLUMNAS_DE_LOOKS), comprobarTabla(BUSQUEDAS, 'wikidata_id')]);
    },

    async reservar(userId, id, limite) {
      const { data, error } = await client.rpc('reservar_ficha_referente', {
        p_user_id: userId,
        p_wikidata_id: id,
        p_limite: limite,
      });
      lanzarSiFallo(error);
      return leerReserva(data, ESTADOS_SIN_RESERVA);
    },

    async guardar(fila, { looks, proximoIntento }) {
      // Sin nada que decir de los looks no se nombran sus columnas: así se guarda igual aunque falte el SQL.
      const deLooks = looks || proximoIntento ? { looks_web: looks, looks_web_proximo_intento: proximoIntento?.toISOString() ?? null } : {};
      const { error } = await client.from(CATALOGO).upsert({ ...fila, ...deLooks }, { onConflict: 'wikidata_id', ignoreDuplicates: true });
      lanzarSiFallo(error);
      const guardada = await getFicha(fila.wikidata_id);
      if (!guardada) throw new StoreError('guardar', 'La ficha no quedó guardada.');
      return guardada;
    },

    async cerrar(reserva, cierre) {
      const { error } = await client.from(GENERACIONES).update({ estado: cierre }).eq('id', reserva);
      lanzarSiFallo(error);
    },

    async getLooks(id) {
      const columnas = `${COLUMNAS_DE_FICHA}, ${COLUMNAS_DE_LOOKS}`;
      const { data, error } = await client.from(CATALOGO).select(columnas).eq('wikidata_id', id).maybeSingle();
      lanzarSiFallo(error);
      if (!data) return null;
      const { looks_web: looks, looks_web_proximo_intento: proximo, ...ficha } = data as unknown as FilaReferente & {
        looks_web: LookReferente[] | null;
        looks_web_proximo_intento: string | null;
      };
      return { ficha, looks, proximoIntento: proximo === null ? null : new Date(proximo) };
    },

    async reservarLooks(id, { proximoIntento }, hasta) {
      // Postgres hace esperar al segundo de dos updates a la misma fila y le vuelve a revisar las condiciones: gana uno solo.
      const update = client.from(CATALOGO).update({ looks_web_proximo_intento: hasta.toISOString() }).eq('wikidata_id', id);
      // La misma fecha que se leyó, que en la tabla puede tener microsegundos. Unos looks sin fecha están completos: no se tocan.
      const siNadieLosReservo = proximoIntento
        ? update.gte(PROXIMO_INTENTO, proximoIntento.toISOString()).lt(PROXIMO_INTENTO, new Date(proximoIntento.getTime() + 1).toISOString())
        : update.is(PROXIMO_INTENTO, null).is('looks_web', null);
      const { data, error } = await siNadieLosReservo.select('wikidata_id');
      lanzarSiFallo(error);
      return (data ?? []).length > 0;
    },

    async guardarLooks(id, { looks, proximoIntento }, estilo) {
      const { data, error } = await client
        .from(CATALOGO)
        .update({ ...estilo, looks_web: looks, looks_web_proximo_intento: proximoIntento && proximoIntento.toISOString() })
        .eq('wikidata_id', id)
        .not(PROXIMO_INTENTO, 'is', null) // la reserva deja una fecha: sin ella, otra persona ya los completó
        .select(COLUMNAS_DE_FICHA);
      lanzarSiFallo(error);
      return ((data ?? []) as unknown as FilaReferente[])[0] ?? null;
    },

    async postergarLooks(id, proximoIntento) {
      const { error } = await client
        .from(CATALOGO)
        .update({ looks_web_proximo_intento: proximoIntento.toISOString() })
        .eq('wikidata_id', id)
        .not(PROXIMO_INTENTO, 'is', null);
      lanzarSiFallo(error);
    },

    async getCandidatas(id) {
      // Todas las columnas: incompletas_at es de la migración nueva y, nombrándola, sin ella esto fallaría.
      const { data, error } = await client.from(BUSQUEDAS).select('*').eq('wikidata_id', id).maybeSingle();
      lanzarSiFallo(error);
      return data ? sinControl(data as FilaDeBusquedas) : SIN_CANDIDATAS;
    },

    async anotarIntento(id, { candidatas, control }, nuevo) {
      const esElPrimero = control.dia === ''; // no hay control, y puede no haber fila
      if (esElPrimero) await crearVacia(id);
      const anotar = client.from(BUSQUEDAS).update({ candidatas: conControl(candidatas, nuevo) }).eq('wikidata_id', id);
      // Como en reservarLooks: al segundo de dos a la vez, Postgres le vuelve a revisar esta condición y ya no la cumple.
      const siNadieAnoto = esElPrimero ? anotar.not('candidatas', 'cs', CUALQUIER_CONTROL) : anotar.filter('candidatas', 'cs', mismoIntento(control));
      const { data, error } = await siNadieAnoto.select('wikidata_id');
      lanzarSiFallo(error);
      return (data ?? []).length > 0;
    },

    async guardarCandidatas(id, { candidatas, fecha, control }) {
      // La fecha va escrita: si ya había unas vencidas, el valor por defecto de la columna no se vuelve a calcular.
      const fila = { wikidata_id: id, candidatas: conControl(candidatas, control), created_at: fecha.toISOString() };
      const { error } = await client.from(BUSQUEDAS).upsert(fila, { onConflict: 'wikidata_id' });
      lanzarSiFallo(error);
    },

    async comprobarVersiones() {
      await Promise.all([
        comprobarTabla(VERSIONES, 'wikidata_id'),
        comprobarTabla(VERSIONES_PEDIDAS, 'id'),
        comprobarTabla(BUSQUEDAS, 'candidatas_extra, extra_created_at, reservada_hasta, incompletas_at'),
      ]);
    },

    async getFotosGuardadas(id) {
      const { data, error } = await client
        .from(BUSQUEDAS)
        .select('candidatas, created_at, incompletas_at, candidatas_extra, extra_created_at, reservada_hasta')
        .eq('wikidata_id', id)
        .maybeSingle();
      lanzarSiFallo(error);
      if (!data) return SIN_FOTOS;
      const fila = data as FilaDeBusquedas & {
        candidatas_extra: CandidataLook[] | null;
        extra_created_at: string | null;
        reservada_hasta: string | null;
      };
      return {
        ...sinControl(fila),
        extra: fila.candidatas_extra,
        fechaExtra: fila.extra_created_at === null ? null : new Date(fila.extra_created_at),
        reservadaHasta: fila.reservada_hasta === null ? null : new Date(fila.reservada_hasta),
      };
    },

    async reservarRenovacion(id, desde, ahora, hasta) {
      await crearVacia(id);
      return reservarBusqueda(id, ahora, hasta, (update) => update.lt('created_at', desde.toISOString()));
    },

    reservarMasFotos: (id, ahora, hasta) => reservarBusqueda(id, ahora, hasta, (update) => update.is('candidatas_extra', null)),

    async guardarMasFotos(id, { candidatas, control }, extra, ahora) {
      const { error } = await client
        .from(BUSQUEDAS)
        .update({ candidatas: conControl(candidatas, control), candidatas_extra: extra, extra_created_at: ahora.toISOString() })
        .eq('wikidata_id', id);
      lanzarSiFallo(error);
    },

    async soltarBusqueda(id) {
      const { error } = await client.from(BUSQUEDAS).update({ reservada_hasta: null }).eq('wikidata_id', id);
      lanzarSiFallo(error);
    },

    async reservarVersion(userId, id, limite) {
      const { data, error } = await client.rpc('reservar_version_referente', { p_user_id: userId, p_wikidata_id: id, p_limite: limite });
      lanzarSiFallo(error);
      if (data === null || typeof data === 'string') return data;
      throw new StoreError('reserva', 'La base contestó una reserva que no se entiende.');
    },

    async cerrarVersion(reserva, cierre) {
      const { error } = await client.from(VERSIONES_PEDIDAS).update({ estado: cierre }).eq('id', reserva);
      lanzarSiFallo(error);
    },

    async guardarVersion(userId, version, ahora) {
      const { error } = await client
        .from(VERSIONES)
        .upsert({ ...version, user_id: userId, updated_at: ahora.toISOString() }, { onConflict: 'user_id,wikidata_id' });
      lanzarSiFallo(error);
    },

    async getLooksDeVersion(userId, id) {
      const { data, error } = await client.from(VERSIONES).select('looks').eq('user_id', userId).eq('wikidata_id', id).maybeSingle();
      lanzarSiFallo(error);
      return (data as Pick<FilaVersion, 'looks'> | null)?.looks ?? [];
    },

    async comprobarPrendas() {
      await Promise.all([comprobarTabla(PRENDAS_DE_FOTO, 'foto_id'), comprobarTabla(FOTOS_PEDIDAS, 'id')]);
    },

    async getPrendas(id, fotoId) {
      const { data, error } = await client.from(PRENDAS_DE_FOTO).select('prendas').eq('wikidata_id', id).eq('foto_id', fotoId).maybeSingle();
      lanzarSiFallo(error);
      return (data as Pick<FilaPrendasDeFoto, 'prendas'> | null)?.prendas ?? null;
    },

    async reservarFoto(userId, id, fotoId, limite) {
      const { data, error } = await client.rpc('reservar_foto_referente', {
        p_user_id: userId,
        p_wikidata_id: id,
        p_foto_id: fotoId,
        p_limite: limite,
      });
      lanzarSiFallo(error);
      return leerReserva(data, ESTADOS_SIN_RESERVA_DE_FOTO);
    },

    async cerrarFoto(reserva, cierre) {
      const { error } = await client.from(FOTOS_PEDIDAS).update({ estado: cierre }).eq('id', reserva);
      lanzarSiFallo(error);
    },

    async guardarPrendas(fila) {
      const { error } = await client.from(PRENDAS_DE_FOTO).upsert(fila, { onConflict: 'wikidata_id,foto_id', ignoreDuplicates: true });
      lanzarSiFallo(error);
    },
  };
}
