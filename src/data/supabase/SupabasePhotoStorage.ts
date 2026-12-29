import type { SupabaseClient } from '@supabase/supabase-js';
import type { CurrentUserId } from '../../domain/repositories/AuthRepository';
import type { PhotoStorage } from '../../domain/services/PhotoStorage';
import { uploadPhoto } from './uploadPhoto';

/** Bucket privado de Supabase Storage (ver supabase/migrations). */
export const GARMENT_PHOTOS_BUCKET = 'garment-photos';

/**
 * Fotos de las prendas en Supabase Storage. Cada cuenta sube a su propia carpeta ("<user_id>/archivo.jpg"):
 * las políticas del bucket no dejan leer ni escribir en la carpeta de otra.
 */
export class SupabasePhotoStorage implements PhotoStorage {
  constructor(
    private readonly client: SupabaseClient,
    private readonly currentUserId: CurrentUserId,
  ) {}

  async save(sourceUri: string): Promise<string> {
    const userId = await this.currentUserId();
    const { ref, error } = await uploadPhoto(this.client, GARMENT_PHOTOS_BUCKET, userId, sourceUri);
    if (error) throw new Error('No pudimos subir la foto. Revisá tu conexión y probá de nuevo.');
    return ref;
  }

  async remove(ref: string): Promise<void> {
    const { error } = await this.client.storage.from(GARMENT_PHOTOS_BUCKET).remove([ref]);
    if (error) throw new Error('No pudimos borrar la foto.');
  }
}
