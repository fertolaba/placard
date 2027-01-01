import type { EditorDeFoto } from '../../domain/services/EditorDeFoto';
import { prepareLocalPhoto, type LocalPhoto } from './fotoLocal';
import { orientarArchivo } from './orientarArchivo';

/** Versión para iPhone y Android: una foto de la nube primero se baja, y esa copia se borra al terminar. */
export function createEditorDeFoto(): EditorDeFoto {
  return {
    async orientar(uri, orientacion) {
      let foto: LocalPhoto | null = null;
      try {
        foto = await prepareLocalPhoto(uri);
        return await orientarArchivo(foto.file.uri, orientacion, uri);
      } catch (error) {
        // El mensaje puede traer la dirección firmada de la foto: no va a la consola ni a la pantalla.
        console.warn('[editor de foto] no se pudo orientar una foto:', error instanceof Error ? error.name : 'error');
        throw new Error('No pudimos espejar o girar la foto. Probá de nuevo.');
      } finally {
        if (foto?.temporary && foto.file.exists) foto.file.delete();
      }
    },
  };
}
