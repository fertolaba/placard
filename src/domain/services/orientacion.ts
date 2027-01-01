/** Hacia qué lado de la foto apunta la punta de un calzado. */
export type Punta = 'izquierda' | 'derecha';

/** Hacia dónde queda todo el calzado del placard. */
export const PUNTA_DE_LA_APP: Punta = 'derecha';

/** Cómo se ve una foto respecto de su archivo: primero se espeja (izquierda-derecha) y después se gira, en cuartos de vuelta horarios. */
export interface Orientacion {
  espejada: boolean;
  giros: 0 | 1 | 2 | 3;
}

export const SIN_CAMBIOS: Orientacion = { espejada: false, giros: 0 };

export const esLaMisma = (a: Orientacion, b: Orientacion): boolean => a.espejada === b.espejada && a.giros === b.giros;

export const hayCambios = (orientacion: Orientacion): boolean => !esLaMisma(orientacion, SIN_CAMBIOS);

/** Espeja lo que se está viendo. Dos veces es lo mismo que ninguna, también con la foto girada. */
export const espejar = ({ espejada, giros }: Orientacion): Orientacion => ({ espejada: !espejada, giros: ((4 - giros) % 4) as Orientacion['giros'] });

/** Gira lo que se está viendo un cuarto de vuelta horario. Cuatro veces es lo mismo que ninguna. */
export const girar = ({ espejada, giros }: Orientacion): Orientacion => ({ espejada, giros: ((giros + 1) % 4) as Orientacion['giros'] });

/** Una foto espejada: el "después" de un calzado que apuntaba para el otro lado. */
export const DADA_VUELTA = espejar(SIN_CAMBIOS);

/** Si hay que dar vuelta la foto de un calzado. `null` = no se sabe (de frente, de arriba o el par en distintas direcciones): no se toca. */
export const hayQueDarVuelta = (punta: Punta | null): boolean => punta !== null && punta !== PUNTA_DE_LA_APP;
