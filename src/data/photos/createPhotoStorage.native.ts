import { Directory, File, Paths } from 'expo-file-system';
import { buildPhotoRef, type LocalPhotoStorage } from './photoRefs';

const PHOTOS_DIRECTORY = 'garments';

function fileFor(ref: string): File {
  return new File(Paths.document, ...ref.split('/'));
}

/** Versión para iPhone y Android: guarda las fotos en la carpeta privada de la app. */
export function createPhotoStorage(): LocalPhotoStorage {
  return {
    async save(sourceUri, espejada) {
      new Directory(Paths.document, PHOTOS_DIRECTORY).create({ idempotent: true });
      const ref = buildPhotoRef(PHOTOS_DIRECTORY, sourceUri, espejada);
      const copia = fileFor(ref);
      try {
        await new File(sourceUri).copy(copia);
        if (copia.exists && copia.size > 0) return ref;
      } catch (error) {
        console.warn('[fotos] no se pudo copiar una foto:', error instanceof Error ? error.name : 'error');
      }
      if (copia.exists) copia.delete(); // que no quede a medio copiar
      throw new Error('No pudimos guardar la foto en el teléfono. Fijate si tiene espacio y probá de nuevo.');
    },
    resolve(ref) {
      return fileFor(ref).uri;
    },
    async remove(ref) {
      const file = fileFor(ref);
      if (file.exists) file.delete();
    },
  };
}