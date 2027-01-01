import { File } from 'expo-file-system';

/** Borra un archivo temporal del teléfono. Nunca lanza: si queda, lo limpia el sistema. */
export function borrarTemporal(uri: string): void {
  try {
    const archivo = new File(uri);
    if (archivo.exists) archivo.delete();
  } catch {
    // Una dirección que no es de un archivo: no hay nada que borrar.
  }
}
