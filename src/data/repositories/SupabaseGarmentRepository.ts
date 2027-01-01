import type { SupabaseClient } from '@supabase/supabase-js';
import { isFormalidad } from '../../domain/entities/Formality';
import {
  GARMENT_SUBTIPOS,
  isCalzadoTipo,
  isEstampado,
  isMaterial,
  isSubtipoDe,
  type DetalleDePrenda,
  type Garment,
  type GarmentCategory,
  type NewGarment,
  type ZonaDeColor,
} from '../../domain/entities/Garment';
import { SEASONS, normalizeSeasons } from '../../domain/entities/Season';
import type { CurrentUserId } from '../../domain/repositories/AuthRepository';
import type { GarmentChanges, GarmentRepository } from '../../domain/repositories/GarmentRepository';
import type { SessionCache } from '../../domain/services/SessionCache';
import { parseSecondaryColors, sumarZonas } from '../mappers/secondaryColors';
import { SignedUrls } from '../supabase/SignedUrls';
import { GARMENT_PHOTOS_BUCKET } from '../supabase/SupabasePhotoStorage';

/** Forma de la fila en la tabla public.garments (ver supabase/migrations). */
interface GarmentRow {
  id: string;
  name: string;
  category: GarmentCategory;
  color_hex: string;
  color_name: string;
  secondary_colors: unknown; // jsonb: [{"name":"Blanco","hex":"#EDEAE4","zona":"detalle"}]; sin zona = no se sabe
  seasons: string[];
  sporty: boolean;
  classic: boolean;
  corte: string | null;
  calzado_tipo: string | null; // null = no es calzado o es una prenda vieja
  estampado: string | null; // null = prenda vieja o no se sabe
  formalidad: string | null; // null = prenda vieja o no se sabe
  subtipo?: string | null; // null = no se sabe; no viene si a la base le faltan las columnas del detalle
  material?: string | null;
  photo_path: string | null;
  created_at: string;
}

const COLUMNS = 'id, name, category, color_hex, color_name, secondary_colors, seasons, sporty, classic, corte, calzado_tipo, estampado, formalidad, photo_path, created_at';
/** Las dos del detalle van aparte: la app tiene que andar igual si todavía no se corrió su migración. */
const DETALLE = 'subtipo, material';
const columnas = (conDetalle: boolean): string => (conDetalle ? `${COLUMNS}, ${DETALLE}` : COLUMNS);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LOAD_ERROR = 'No pudimos cargar tus prendas. Revisá tu conexión y probá de nuevo.';
const SAVE_ERROR = 'No pudimos guardar la prenda. Revisá tu conexión y probá de nuevo.';
const DELETE_ERROR = 'No pudimos borrar la prenda. Revisá tu conexión y probá de nuevo.';
const NOT_FOUND = 'La prenda ya no existe.';

interface SupabaseError {
  code?: string;
  message?: string;
}
interface Respuesta {
  data: unknown;
  error: SupabaseError | null;
}

/** 42703 lo contesta Postgres (al leer) y PGRST204 la API (al escribir). El mensaje nombra la columna: puede faltar otra. */
const SIN_COLUMNA = new Set(['42703', 'PGRST204']);
const faltaElDetalle = (error: SupabaseError | null): boolean =>
  SIN_COLUMNA.has(error?.code ?? '') && /\b(subtipo|material)\b/.test(error?.message ?? '');

/** El mensaje para la persona es genérico; en desarrollo se deja en la consola el error real de Supabase (sin datos personales). */
function fail(message: string, error: SupabaseError): Error {
  if (__DEV__) console.warn('[prendas] Supabase devolvió un error:', error.code ?? 'sin código', error.message ?? '');
  return new Error(message);
}

function toRow(data: GarmentChanges, conDetalle: boolean) {
  return {
    ...(data.name !== undefined && { name: data.name }),
    category: data.category,
    color_hex: data.colorHex,
    color_name: data.colorName,
    secondary_colors: data.secondaryColors,
    seasons: data.seasons,
    sporty: data.sporty,
    classic: data.classic,
    corte: data.corte ?? null, // sin corte = se borra el que tenía
    calzado_tipo: data.calzadoTipo ?? null,
    estampado: data.estampado ?? null,
    formalidad: data.formalidad ?? null,
    ...(data.photoRef !== undefined && { photo_path: data.photoRef }),
    ...(conDetalle && { subtipo: data.subtipo ?? null, material: data.material ?? null }),
  };
}

/**
 * Prendas en Supabase. Cada consulta filtra por el user_id de la sesión (y RLS lo exige del lado del servidor).
 * Las fotos están en un bucket privado: se muestran con direcciones firmadas que se guardan en memoria
 * para no pedirlas de nuevo en cada recarga. Ese caché se vacía al cerrar sesión.
 */
export class SupabaseGarmentRepository implements GarmentRepository, SessionCache {
  private readonly signedUrls: SignedUrls;
  /** Si la base tiene las columnas del detalle; null = todavía no se sabe. Es igual para todas las cuentas: clear() no lo toca. */
  private conDetalle: boolean | null = null;

  constructor(
    private readonly client: SupabaseClient,
    private readonly currentUserId: CurrentUserId,
  ) {
    this.signedUrls = new SignedUrls(client, GARMENT_PHOTOS_BUCKET);
  }

  clear(): void {
    this.signedUrls.clear();
  }

  /** Hace el pedido con las columnas del detalle y, si a la base le faltan, lo repite una vez sin ellas y no las pide más. */
  private async pedir(pedido: (conDetalle: boolean) => PromiseLike<Respuesta>): Promise<Respuesta> {
    if (this.conDetalle === false) return pedido(false);
    const respuesta = await pedido(true);
    if (!faltaElDetalle(respuesta.error)) {
      if (!respuesta.error) this.conDetalle = true;
      return respuesta;
    }
    this.anotarQueFalta(respuesta.error);
    return pedido(false);
  }

  private anotarQueFalta(error: SupabaseError | null): void {
    if (this.conDetalle === false) return; // ya se avisó
    this.conDetalle = false;
    console.warn(
      '[prendas] Faltan las columnas subtipo y material en Supabase: la app funciona igual, sin esos dos datos. ' +
        'Corré la migración 20261231000000_garment_material_subtipo.sql en el SQL Editor y volvé a abrir la app.',
      error?.code ?? 'sin código',
    );
  }

  private async toGarments(rows: GarmentRow[]): Promise<Garment[]> {
    // Si falla, las prendas se muestran igual (sin foto) y se vuelve a intentar en la próxima carga.
    const { urls } = await this.signedUrls.get(rows.flatMap((row) => (row.photo_path ? [row.photo_path] : [])));
    return rows.map((row) => {
      const seasons = normalizeSeasons(row.seasons ?? []);
      return {
        id: row.id,
        name: row.name,
        category: row.category,
        colorHex: row.color_hex,
        colorName: row.color_name,
        secondaryColors: parseSecondaryColors(row.secondary_colors),
        seasons: seasons.length > 0 ? seasons : [...SEASONS], // si el dato está dañado, no se esconde la prenda
        sporty: row.sporty,
        classic: row.classic,
        corte: row.corte ?? undefined,
        calzadoTipo: isCalzadoTipo(row.calzado_tipo) ? row.calzado_tipo : undefined,
        estampado: isEstampado(row.estampado) ? row.estampado : undefined,
        formalidad: isFormalidad(row.formalidad) ? row.formalidad : undefined,
        subtipo: isSubtipoDe(row.category, row.subtipo) ? row.subtipo : undefined,
        material: isMaterial(row.material) ? row.material : undefined,
        photoRef: row.photo_path,
        imageUri: row.photo_path ? (urls.get(row.photo_path) ?? null) : null,
        createdAt: new Date(row.created_at),
      };
    });
  }

  async getAll(): Promise<Garment[]> {
    const userId = await this.currentUserId();
    const { data, error } = await this.pedir((conDetalle) =>
      this.client
        .from('garments')
        .select(columnas(conDetalle))
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .order('id'),
    );
    if (error) throw fail(LOAD_ERROR, error);
    return this.toGarments(data as GarmentRow[]);
  }

  async getById(id: string): Promise<Garment | null> {
    if (!UUID.test(id)) return null; // un id que no es de esta tabla (por ejemplo, de la base del teléfono)
    const userId = await this.currentUserId();
    const { data, error } = await this.pedir((conDetalle) =>
      this.client.from('garments').select(columnas(conDetalle)).eq('id', id).eq('user_id', userId).maybeSingle(),
    );
    if (error) throw fail(LOAD_ERROR, error);
    return data ? (await this.toGarments([data as GarmentRow]))[0] : null;
  }

  async add(input: NewGarment): Promise<Garment> {
    const userId = await this.currentUserId();
    const { data, error } = await this.pedir((conDetalle) =>
      this.client
        .from('garments')
        .insert({ ...toRow(input, conDetalle), user_id: userId })
        .select(columnas(conDetalle))
        .single(),
    );
    if (error) throw fail(SAVE_ERROR, error);
    return (await this.toGarments([data as GarmentRow]))[0];
  }

  async update(id: string, data: GarmentChanges): Promise<Garment> {
    if (!UUID.test(id)) throw new Error(NOT_FOUND);
    const userId = await this.currentUserId();
    const { data: row, error } = await this.pedir((conDetalle) =>
      this.client
        .from('garments')
        .update(toRow(data, conDetalle))
        .eq('id', id)
        .eq('user_id', userId)
        .select(columnas(conDetalle))
        .maybeSingle(),
    );
    if (error) throw fail(SAVE_ERROR, error);
    if (!row) throw new Error(NOT_FOUND);
    return (await this.toGarments([row as GarmentRow]))[0];
  }

  /** Lanza un error si no borró ninguna fila: Supabase no lo toma como una falla, y pasa si se cambió de cuenta con el borrado en camino. */
  async remove(id: string): Promise<void> {
    if (!UUID.test(id)) return;
    const userId = await this.currentUserId();
    const { data, error } = await this.client.from('garments').delete().eq('id', id).eq('user_id', userId).select('id');
    if (error) throw fail(DELETE_ERROR, error);
    if (data.length === 0) throw new Error(DELETE_ERROR);
  }

  /** Lo contesta lo que ya se haya pedido; si todavía no se pidió nada, lo averigua. Lanza un error si no pudo, y no lo recuerda. */
  async guardaDetalle(): Promise<boolean> {
    if (this.conDetalle !== null) return this.conDetalle;
    const userId = await this.currentUserId();
    const { error } = await this.client.from('garments').select(DETALLE).eq('user_id', userId).limit(1);
    if (faltaElDetalle(error)) {
      this.anotarQueFalta(error);
      return false;
    }
    if (error) throw fail(LOAD_ERROR, error);
    this.conDetalle = true;
    return true;
  }

  async completarDetalle(id: string, category: GarmentCategory, { subtipo, material }: DetalleDePrenda): Promise<void> {
    if (!UUID.test(id)) return;
    const userId = await this.currentUserId();
    // Cada dato en su pedido: que uno ya esté cargado no impide completar el otro.
    if (isSubtipoDe(category, subtipo)) await this.completar(id, userId, category, 'subtipo', subtipo);
    if (isMaterial(material)) await this.completar(id, userId, category, 'material', material);
  }

  async completarZonas(id: string, zonas: ReadonlyMap<string, ZonaDeColor>): Promise<void> {
    if (!UUID.test(id)) return;
    const userId = await this.currentUserId();
    const { data, error } = await this.client.from('garments').select('secondary_colors').eq('id', id).eq('user_id', userId).maybeSingle();
    if (error) throw fail(LOAD_ERROR, error);
    const guardados = (data as Pick<GarmentRow, 'secondary_colors'> | null)?.secondary_colors;
    const colores = sumarZonas(guardados, zonas);
    if (!colores) return;
    // La condición sobre lo que se leyó: si la persona cambió los colores mientras tanto, gana lo suyo.
    const { error: errorAlGuardar } = await this.client
      .from('garments')
      .update({ secondary_colors: colores })
      .eq('id', id)
      .eq('user_id', userId)
      .eq('secondary_colors', JSON.stringify(guardados));
    if (errorAlGuardar) throw fail(SAVE_ERROR, errorAlGuardar);
  }

  /** Que no cambie ninguna fila no es un error: el dato ya estaba, o la prenda se borró o cambió de categoría. */
  private async completar(id: string, userId: string, category: GarmentCategory, columna: 'subtipo' | 'material', valor: string): Promise<void> {
    if (this.conDetalle === false) return;
    const pedido = this.client.from('garments').update({ [columna]: valor }).eq('id', id).eq('user_id', userId).eq('category', category);
    // Un subtipo de otra categoría (quedó de una versión vieja de la app, que la cambió sin conocer la columna) se lee como vacío.
    const { error } = await (columna === 'subtipo'
      ? pedido.or(`subtipo.is.null,subtipo.not.in.(${GARMENT_SUBTIPOS[category].join(',')})`)
      : pedido.is(columna, null));
    if (faltaElDetalle(error)) this.anotarQueFalta(error);
    else if (error) throw fail(SAVE_ERROR, error);
  }

  async cambiarFoto(id: string, photoRef: string, anterior: string): Promise<Garment | null> {
    return this.cambiarSiSigue('photo_path', id, photoRef, anterior);
  }

  async cambiarNombre(id: string, nombre: string, anterior: string): Promise<Garment | null> {
    return this.cambiarSiSigue('name', id, nombre, anterior);
  }

  private async cambiarSiSigue(columna: 'photo_path' | 'name', id: string, valor: string, anterior: string): Promise<Garment | null> {
    if (!UUID.test(id)) return null;
    const userId = await this.currentUserId();
    const { data: row, error } = await this.pedir((conDetalle) =>
      this.client
        .from('garments')
        .update({ [columna]: valor })
        .eq('id', id)
        .eq('user_id', userId)
        .eq(columna, anterior)
        .select(columnas(conDetalle))
        .maybeSingle(),
    );
    if (error) throw fail(SAVE_ERROR, error);
    return row ? (await this.toGarments([row as GarmentRow]))[0] : null;
  }
}
