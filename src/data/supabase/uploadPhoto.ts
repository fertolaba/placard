import type { SupabaseClient } from '@supabase/supabase-js';
import { buildPhotoRef, extensionOf } from '../photos/photoRefs';
import { readPhotoBytes } from './readPhotoBytes';
import type { StorageFailure } from './SignedUrls';

const CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  webp: 'image/webp',
};

/**
 * Sube una foto a la carpeta de la cuenta ("<user_id>/archivo.jpg") de un bucket privado: las políticas no dejan leer ni
 * escribir en la carpeta de otra. Devuelve su ruta y, si no se pudo subir, por qué. Falla si no se puede leer la foto.
 */
export async function uploadPhoto(
  client: SupabaseClient,
  bucket: string,
  userId: string,
  sourceUri: string,
): Promise<{ ref: string; error: StorageFailure | null }> {
  const ref = buildPhotoRef(userId, sourceUri);
  const bytes = await readPhotoBytes(sourceUri);
  const { error } = await client.storage.from(bucket).upload(ref, bytes, {
    contentType: CONTENT_TYPES[extensionOf(sourceUri)] ?? 'image/jpeg',
    upsert: false,
  });
  return { ref, error };
}
