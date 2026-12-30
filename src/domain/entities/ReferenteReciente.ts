import type { ResultadoReferente } from './Referente';

/** Alguien cuya ficha se abrió desde el buscador: lo justo para volver a mostrar su fila sin buscar nada. */
export type ReferenteReciente = Pick<ResultadoReferente, 'id' | 'nombre' | 'ocupacion' | 'fotoUrl'>;

export const MAX_RECIENTES = 10;
