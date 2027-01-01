import type { EditorDeFoto } from '../../domain/services/EditorDeFoto';
import { orientarArchivo } from './orientarArchivo';

/** Versión para la web: el navegador abre la dirección directamente. En el celular va el ".native" de al lado. */
export function createEditorDeFoto(): EditorDeFoto {
  return { orientar: (uri, orientacion) => orientarArchivo(uri, orientacion, uri) };
}
