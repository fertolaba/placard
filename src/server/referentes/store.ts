/**
 * Las tablas del buscador vistas desde la Edge Function (ver supabase/migrations/20261228000000_referentes.sql y, para los
 * looks, 20261228020000_referentes_looks_web.sql).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { LookReferente } from '../../domain/entities/Referente';
import { COLUMNAS_DE_FICHA } from './columnas';
import type { CandidataLook, FilaReferente } from './contract';

/** Cómo terminó una ficha que se le pidió a la IA. 'fallida' (la IA no contestó) es la única que no cuenta en el límite. */
export type CierreDeReserva = 'guardada' | 'sin_informacion' | 'invalida' | 'fallida';

/** Lo que contesta public.reservar_ficha_referente. */
export type Reserva = { estado: 'ok'; id: string } | { estado: 'existe' | 'en_curso' | 'sin_informacion' | 'limite' };

/** Lo que se rehace al ver las fotos. El nombre, el género y la foto de perfil salen de Wikidata: esos no se tocan. */
export type EstiloDeFila = Omit<
  FilaReferente,
  'wikidata_id' | 'nombre' | 'genero' | 'foto_url' | 'foto_autor' | 'foto_licencia' | 'foto_licencia_url' | 'foto_pagina_url'
>;

/** Los looks de una ficha. Las columnas son de otra migración: van aparte para que, sin ella, la ficha ande igual. */
export interface EstadoDeLooks {
  looks: LookReferente[] | null; // null = todavía no se buscaron; [] = se buscaron y ninguna sirve
  proximoIntento: Date | null; // null = se pueden buscar ya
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
  /** En un solo paso: si nadie los está eligiendo y ya se puede intentar, los reserva `hasta` ese momento. false = no pudo. */
  reservarLooks(id: string, ahora: Date, hasta: Date): Promise<boolean>;
  /** Guarda los looks y, si se rehízo, el estilo. Devuelve la fila como quedó; null = otra persona los guardó antes. */
  guardarLooks(id: string, looks: LookReferente[], estilo: EstiloDeFila | null): Promise<FilaReferente | null>;
  /** Suelta la reserva sin looks: no se vuelve a probar hasta `proximoIntento`. */
  postergarLooks(id: string, proximoIntento: Date): Promise<void>;
  /** Las fotos que ya se encontraron para esa persona, si son de esa fecha o más nuevas. null = hay que buscarlas. */
  getCandidatas(id: string, desde: Date): Promise<CandidataLook[] | null>;
  guardarCandidatas(id: string, candidatas: CandidataLook[], ahora: Date): Promise<void>;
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
const COLUMNAS_DE_LOOKS = 'looks_web, looks_web_proximo_intento';
const ESTADOS_SIN_RESERVA = ['existe', 'en_curso', 'sin_informacion', 'limite'] as const;

function lanzarSiFallo(error: { code?: string; message?: string } | null): void {
  if (error) throw new StoreError(error.code || 'sin código', error.message ?? '');
}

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
      const { estado, reserva } = (data ?? {}) as { estado?: unknown; reserva?: unknown };
      if (estado === 'ok' && typeof reserva === 'string') return { estado, id: reserva };
      const sinReserva = ESTADOS_SIN_RESERVA.find((conocido) => conocido === estado);
      if (!sinReserva) throw new StoreError('reserva', 'La base contestó una reserva que no se entiende.');
      return { estado: sinReserva };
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

    async reservarLooks(id, ahora, hasta) {
      // Postgres hace esperar al segundo de dos updates a la misma fila y le vuelve a revisar las condiciones: gana uno solo.
      const { data, error } = await client
        .from(CATALOGO)
        .update({ looks_web_proximo_intento: hasta.toISOString() })
        .eq('wikidata_id', id)
        .is('looks_web', null)
        .or(`looks_web_proximo_intento.is.null,looks_web_proximo_intento.lte."${ahora.toISOString()}"`)
        .select('wikidata_id');
      lanzarSiFallo(error);
      return (data ?? []).length > 0;
    },

    async guardarLooks(id, looks, estilo) {
      const { data, error } = await client
        .from(CATALOGO)
        .update({ ...estilo, looks_web: looks, looks_web_proximo_intento: null })
        .eq('wikidata_id', id)
        .is('looks_web', null)
        .select(COLUMNAS_DE_FICHA);
      lanzarSiFallo(error);
      return ((data ?? []) as unknown as FilaReferente[])[0] ?? null;
    },

    async postergarLooks(id, proximoIntento) {
      const { error } = await client
        .from(CATALOGO)
        .update({ looks_web_proximo_intento: proximoIntento.toISOString() })
        .eq('wikidata_id', id)
        .is('looks_web', null);
      lanzarSiFallo(error);
    },

    async getCandidatas(id, desde) {
      const { data, error } = await client
        .from(BUSQUEDAS)
        .select('candidatas')
        .eq('wikidata_id', id)
        .gte('created_at', desde.toISOString())
        .maybeSingle();
      lanzarSiFallo(error);
      return (data as { candidatas: CandidataLook[] } | null)?.candidatas ?? null;
    },

    async guardarCandidatas(id, candidatas, ahora) {
      // La fecha va escrita: si ya había unas vencidas, el valor por defecto de la columna no se vuelve a calcular.
      const { error } = await client
        .from(BUSQUEDAS)
        .upsert({ wikidata_id: id, candidatas, created_at: ahora.toISOString() }, { onConflict: 'wikidata_id' });
      lanzarSiFallo(error);
    },
  };
}
