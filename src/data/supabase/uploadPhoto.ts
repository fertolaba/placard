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

/** De qué tipo es esa foto, según su extensión: el bucket no acepta otros. */
export const contentTypeOf = (uri: string): string => CONTENT_TYPES[extensionOf(uri)] ?? 'image/jpeg';

/**
 * Sube una foto a la carpeta de la cuenta ("<user_id>/archivo.jpg") de un bucket privado: las políticas no dejan leer ni
 * escribir en la carpeta de otra. Devuelve su ruta, cuántos bytes se mandaron y, si no se pudo subir, por qué. Falla si no se puede
 * leer la foto.
 */
export async function uploadPhoto(
  client: SupabaseClient,
  bucket: string,
  userId: string,
  sourceUri: string,
  espejada = false,
): Promise<{ ref: string; size: number; error: StorageFailure | null }> {
  const ref = buildPhotoRef(userId, sourceUri, espejada);
  const bytes = await readPhotoBytes(sourceUri);
  const { error } = await client.storage.from(bucket).upload(ref, bytes, {
    contentType: contentTypeOf(sourceUri),
    upsert: false,
  });
  return { ref, size: bytes.byteLength, error };
}
