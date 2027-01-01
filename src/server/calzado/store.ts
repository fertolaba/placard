/**
 * Las tablas y las fotos que usa la Edge Function `reconocer-calzado` (ver supabase/migrations/20261231010000_calzado_modelos.sql).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ModeloEncontrado } from '../../domain/entities/ModeloDeCalzado';
import { PREFIJO_DE_COPIA } from '../../domain/services/CopiaParaBuscar';
import { StoreError } from '../referentes/store';
import { leerModeloEncontrado } from './contract';
import type { NombreElegido } from './nombreDeTitulos';

/** Cómo terminó una búsqueda. 'fallida' = no quedó nada, pero pudo gastarse. 'sin_gastar' es la única que no cuenta en el límite. */
export type CierreDeBusqueda = 'guardada' | 'fallida' | 'sin_gastar';

/** Lo que contesta public.reservar_busqueda_calzado. */
export type ReservaDeBusqueda = { estado: 'ok'; id: string } | { estado: (typeof SIN_RESERVA_DE_CALZADO)[number] };

export interface PrendaDeLaCuenta {
  category: string;
  photo_path: string | null;
}

/** Las direcciones de la base y de las fotos llevan el id de la cuenta: de cada error queda solo el código. */
export interface CalzadoStore {
  /** null = no existe o no es de esa cuenta. */
  getPrenda(userId: string, garmentId: string): Promise<PrendaDeLaCuenta | null>;
  /** null = todavía no se buscó. */
  getModelo(userId: string, garmentId: string): Promise<ModeloEncontrado | null>;
  /** En un solo paso: comprueba que se pueda buscar y que no se haya buscado ya, y si el límite lo permite, la reserva. */
  reservar(userId: string, garmentId: string, limite: number): Promise<ReservaDeBusqueda>;
  guardar(userId: string, garmentId: string, elegido: NombreElegido): Promise<ModeloEncontrado>;
  cerrar(reserva: string, cierre: CierreDeBusqueda): Promise<void>;
  /** Un link para ver esa foto, que vence solo: el bucket sigue siendo privado. Falla si la foto no está. */
  firmarFoto(ruta: string, segundos: number): Promise<string>;
  /** No falla si ya no está. */
  borrarFoto(ruta: string): Promise<void>;
  /** Las copias de esa cuenta anteriores a `antesDe`: quedan si la app se cierra después de subir una y antes de pedir la búsqueda. */
  borrarCopiasViejas(userId: string, antesDe: Date): Promise<void>;
}

const PRENDAS = 'garments';
const MODELOS = 'calzado_modelos';
const BUSQUEDAS_DE_CALZADO = 'calzado_busquedas';
const FOTOS_DE_PRENDAS = 'garment-photos';
/** Entero: `search` busca en cualquier parte del nombre, y acá se borra. */
const ES_UNA_COPIA = new RegExp(`^${PREFIJO_DE_COPIA}[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$`);
const SIN_RESERVA_DE_CALZADO = ['no_corresponde', 'lista', 'en_curso', 'limite'] as const;

function siNoFallo(error: { code?: string } | null): void {
  if (error) throw new StoreError(error.code || 'base', 'La base contestó con un error.');
}

/** `client` usa la clave de servicio: no pasa por RLS y nunca sale de la función. Por eso cada consulta filtra por la cuenta. */
export function createCalzadoStore(client: SupabaseClient): CalzadoStore {
  const fotos = () => client.storage.from(FOTOS_DE_PRENDAS);

  return {
    async getPrenda(userId, garmentId) {
      const { data, error } = await client.from(PRENDAS).select('category, photo_path').eq('id', garmentId).eq('user_id', userId).maybeSingle();
      siNoFallo(error);
      return data as PrendaDeLaCuenta | null;
    },

    async getModelo(userId, garmentId) {
      const { data, error } = await client
        .from(MODELOS)
        .select('resultado, nombre, respuesta')
        .eq('garment_id', garmentId)
        .eq('user_id', userId)
        .maybeSingle();
      siNoFallo(error);
      if (!data) return null;
      const modelo = leerModeloEncontrado(data);
      if (!modelo) throw new StoreError('modelo', 'El modelo guardado no se entiende.');
      return modelo;
    },

    async reservar(userId, garmentId, limite) {
      const { data, error } = await client.rpc('reservar_busqueda_calzado', { p_user_id: userId, p_garment_id: garmentId, p_limite: limite });
      siNoFallo(error);
      const { estado, reserva } = (data ?? {}) as { estado?: unknown; reserva?: unknown };
      if (estado === 'ok' && typeof reserva === 'string') return { estado, id: reserva };
      const sinReserva = SIN_RESERVA_DE_CALZADO.find((conocido) => conocido === estado);
      if (!sinReserva) throw new StoreError('reserva', 'La base contestó una reserva que no se entiende.');
      return { estado: sinReserva };
    },

    async guardar(userId, garmentId, { resultado, nombre }) {
      const { error } = await client.from(MODELOS).insert({ garment_id: garmentId, user_id: userId, resultado, nombre });
      siNoFallo(error);
      return { resultado, nombre, respuesta: null };
    },

    async cerrar(reserva, cierre) {
      const { error } = await client.from(BUSQUEDAS_DE_CALZADO).update({ estado: cierre }).eq('id', reserva);
      siNoFallo(error);
    },

    async firmarFoto(ruta, segundos) {
      const { data, error } = await fotos().createSignedUrl(ruta, segundos);
      if (error || !data?.signedUrl) throw new StoreError('firmar', 'No se pudo firmar la foto.');
      return data.signedUrl;
    },

    async borrarFoto(ruta) {
      const { error } = await fotos().remove([ruta]);
      if (error) throw new StoreError('borrar', 'No se pudo borrar la copia.');
    },

    async borrarCopiasViejas(userId, antesDe) {
      const { data, error } = await fotos().list(userId, { search: PREFIJO_DE_COPIA });
      if (error) throw new StoreError('listar', 'No se pudieron mirar las copias.');
      const viejas = data.filter(({ name, created_at }) => ES_UNA_COPIA.test(name) && created_at !== null && new Date(created_at) < antesDe);
      if (viejas.length === 0) return;
      const { error: alBorrar } = await fotos().remove(viejas.map(({ name }) => `${userId}/${name}`));
      if (alBorrar) throw new StoreError('borrar', 'No se pudieron borrar las copias.');
    },
  };
}
