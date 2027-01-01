import type { EditorDeFoto } from '../services/EditorDeFoto';
import { hayCambios, type Orientacion } from '../services/orientacion';

export class OrientarFoto {
  constructor(private readonly editor: EditorDeFoto) {}

  /** El archivo listo para guardar: el mismo si no hay nada que cambiar. Lanza un error si no se pudo. */
  async execute(uri: string, orientacion: Orientacion): Promise<string> {
    return hayCambios(orientacion) ? this.editor.orientar(uri, orientacion) : uri;
  }
}
