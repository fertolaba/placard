import type { SupabaseClient } from '@supabase/supabase-js';
import type { FotoPropia } from '../../domain/entities/Referente';
import type { CurrentUserId } from '../../domain/repositories/AuthRepository';
import type { FotosPropiasRepository } from '../../domain/repositories/FotosPropiasRepository';
import { ReferentesError } from '../../domain/repositories/ReferenteCatalogRepository';
import type { SessionCache } from '../../domain/services/SessionCache';
import { SignedUrls, type StorageFailure } from '../supabase/SignedUrls';
import { uploadPhoto } from '../supabase/uploadPhoto';
import { aReferentesError } from './referentesError';

const TABLA = 'user_referente_fotos';
/** Bucket privado (ver supabase/migrations/20261228010000_referentes_looks.sql). */
const BUCKET = 'referente-fotos';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Forma de la fila en public.user_referente_fotos. */
interface FilaDeFoto {
  id: string;
  photo_path: string;
}

function errorDeStorage({ message, status }: StorageFailure): ReferentesError {
  if (/bucket not found/i.test(message)) return new ReferentesError('no-disponible', message);
  return new ReferentesError(status === undefined ? 'sin-conexion' : 'error', message);
}

/**
 * Las fotos que cada cuenta suma a las fichas de los referentes, igual que las de las prendas: el archivo va a un bucket
 * privado, en la carpeta de la cuenta, y se muestra con una dirección firmada. Cada consulta filtra por el user_id de la
 * sesión, y RLS lo exige del lado del servidor. Todo lo que falla sale como ReferentesError.
 */
export class SupabaseFotosPropiasRepository implements FotosPropiasRepository, SessionCache {
  private readonly direcciones: SignedUrls;
  private sesion = 0; // sube con cada clear(): lo que llega de una sesión anterior no se muestra
  private avisado = false;

  constructor(
    private readonly client: SupabaseClient,
    private readonly currentUserId: CurrentUserId,
  ) {
    this.direcciones = new SignedUrls(client, BUCKET);
  }

  clear(): void {
    this.sesion += 1;
    this.avisado = false;
    this.direcciones.clear();
  }

  async getDe(referenteId: string): Promise<FotoPropia[] | null> {
    const { sesion } = this;
    const userId = await this.cuenta();
    const respuesta = await this.client
      .from(TABLA)
      .select('id, photo_path')
      .eq('user_id', userId)
      .eq('referente_id', referenteId)
      .order('created_at', { ascending: false })
      .order('id');
    if (respuesta.error) return this.siFaltaElSql(aReferentesError(respuesta));

    const filas = (respuesta.data ?? []) as FilaDeFoto[];
    const { urls, error } = await this.direcciones.get(filas.map(({ photo_path }) => photo_path));
    if (error && filas.some(({ photo_path }) => !urls.has(photo_path))) return this.siFaltaElSql(errorDeStorage(error));
    if (!(await this.sigueLaCuenta(userId, sesion))) return [];
    // Una fila sin dirección es de un archivo que ya no está: no hay nada que mostrar.
    return filas.flatMap(({ id, photo_path }) => {
      const uri = urls.get(photo_path);
      return uri ? [{ id, referenteId, uri }] : [];
    });
  }

  async agregar(referenteId: string, sourceUri: string): Promise<FotoPropia> {
    const { sesion } = this;
    const userId = await this.cuenta();
    const { ref, error } = await uploadPhoto(this.client, BUCKET, userId, sourceUri).catch(() => {
      throw new ReferentesError('error', 'No se pudo leer la foto elegida.');
    });
    let id: string;
    try {
      if (error) throw errorDeStorage(error);
      if (!(await this.sigueLaCuenta(userId, sesion))) throw new ReferentesError('error', 'La sesión cambió mientras se subía la foto.');
      const respuesta = await this.client
        .from(TABLA)
        .insert({ user_id: userId, referente_id: referenteId, photo_path: ref })
        .select('id')
        .single();
      if (respuesta.error) throw aReferentesError(respuesta);
      id = (respuesta.data as { id: string }).id;
    } catch (motivo) {
      await this.deshacer(userId, ref);
      throw motivo;
    }
    // Ya quedó guardada. Si no se puede firmar la dirección, se muestra la del teléfono hasta la próxima lectura.
    const { urls } = await this.direcciones.get([ref]);
    return { id, referenteId, uri: urls.get(ref) ?? sourceUri };
  }

  async quitar(foto: FotoPropia): Promise<void> {
    if (!UUID.test(foto.id)) return;
    const userId = await this.cuenta();
    const respuesta = await this.client.from(TABLA).delete().eq('id', foto.id).eq('user_id', userId).select('photo_path');
    if (respuesta.error) throw aReferentesError(respuesta);
    for (const { photo_path } of (respuesta.data ?? []) as Pick<FilaDeFoto, 'photo_path'>[]) {
      // Sin su fila la foto ya no se ve: si falla el archivo, no es un error para la persona. Se borra con la cuenta.
      this.direcciones.forget(photo_path);
      await this.borrarArchivo(photo_path);
    }
  }

  private async cuenta(): Promise<string> {
    try {
      return await this.currentUserId();
    } catch {
      throw new ReferentesError('error', 'No hay una sesión iniciada.');
    }
  }

  private async sigueLaCuenta(userId: string, sesion: number): Promise<boolean> {
    return (await this.currentUserId().catch(() => null)) === userId && sesion === this.sesion;
  }

  /** Que no quede nada a medio subir. La fila también: puede haberse guardado aunque la respuesta no haya llegado. */
  private async deshacer(userId: string, ref: string): Promise<void> {
    const { error } = await this.client.from(TABLA).delete().eq('user_id', userId).eq('photo_path', ref);
    if (error) avisar('deshacer la subida de', error);
    await this.borrarArchivo(ref);
  }

  private async borrarArchivo(ref: string): Promise<void> {
    const { error } = await this.client.storage.from(BUCKET).remove([ref]);
    if (error) avisar('borrar el archivo de', error);
  }

  /** null = falta la tabla o el bucket; cualquier otro error, se lanza. */
  private siFaltaElSql(error: ReferentesError): null {
    if (error.motivo !== 'no-disponible') throw error;
    if (!this.avisado) {
      this.avisado = true;
      console.warn(
        '[referentes] Falta dónde guardar las fotos propias en Supabase: la ficha funciona igual, sin poder sumar fotos. ' +
          'Corré la migración 20261228010000_referentes_looks.sql en el SQL Editor.',
      );
    }
    return null;
  }
}

/** Solo el código y el mensaje de Supabase: nunca la ruta, que lleva el id de la cuenta. */
function avisar(que: string, { code, message }: { code?: string; message?: string }): void {
  if (__DEV__) console.warn(`[referentes] No se pudo ${que} una foto propia.`, code ?? 'sin código', message ?? '');
}
