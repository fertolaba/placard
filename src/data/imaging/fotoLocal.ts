import { File, Paths } from 'expo-file-system';

/** Un archivo nuevo en la cache, con un nombre que no se repite. */
export function cacheFile(prefix: string, extension: string): File {
  return new File(Paths.cache, `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${extension}`);
}

export interface LocalPhoto {
  file: File;
  temporary: boolean; // copia hecha solo para este trabajo: se borra al terminar
}

/** Deja la foto en un archivo file:// legible, que es lo único que se puede adjuntar a un envío o abrir para editarla. */
export async function prepareLocalPhoto(imageUri: string, signal?: AbortSignal): Promise<LocalPhoto> {
  // Una prenda ya guardada en la nube tiene una dirección https: primero se baja al teléfono.
  if (/^https?:/i.test(imageUri)) {
    return { file: await File.downloadFileAsync(imageUri, cacheFile('original', 'jpg'), { signal }), temporary: true };
  }
  const source = new File(imageUri);
  if (/^file:/i.test(imageUri)) {
    if (!source.exists) throw new Error('El archivo de la foto no existe');
    return { file: source, temporary: false };
  }
  // ph://, content:// u otra dirección que no es un archivo común: se trabaja con una copia en la cache.
  const copy = cacheFile('original', 'jpg');
  await source.copy(copy);
  return { file: copy, temporary: true };
}
