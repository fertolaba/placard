import { limpiarTextoFicha } from '../../domain/services/fichaReferente';

/** Lo que entra seguro en dos líneas en un iPhone de 375 pt de ancho (unos 45 caracteres por línea, menos lo que baja entero). */
export const MAX_LARGO_CLAVE = 80;

/** Las claves nuevas ya vienen cortas; las de fichas guardadas antes se acortan en una palabra entera. */
export function descripcionDeClave(descripcion: string): string {
  return descripcion.length <= MAX_LARGO_CLAVE ? descripcion : limpiarTextoFicha(descripcion, MAX_LARGO_CLAVE);
}
