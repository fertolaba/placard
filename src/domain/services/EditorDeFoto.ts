import type { Orientacion } from './orientacion';

/** Aplica cambios al archivo de una foto. */
export interface EditorDeFoto {
  /**
   * Una copia de la foto con esa orientación, en un solo paso, en un archivo temporal del teléfono: el original no se toca. `uri` puede
   * ser del teléfono o de la nube. Conserva la transparencia y el tamaño. Lanza un error si no pudo leerla o escribirla.
   */
  orientar(uri: string, orientacion: Orientacion): Promise<string>;
}
