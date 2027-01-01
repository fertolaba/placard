import type { StyleId } from './StyleReference';

/** Un look guardado con el corazón o armado a mano. Guarda las prendas y no una copia: el match se recalcula al mostrarlo. */
export interface SavedOutfit {
  id: string;
  garmentIds: string[];
  styleId: StyleId | null; // null = viene del mazo por color; con estilo = viene de sus variantes
  title?: string; // el nombre que le dio el mazo ("Rojo con neutros"), o el que eligió la persona; las variantes se nombran por sus prendas
  referente?: string; // viene de "Recreá este look": de quién era la foto. Puede tener más de tres prendas
  /** Solo los que armó la persona en "Armá tu outfit": desde cuándo tiene esta combinación (ISO). De ahí sale cuánto pesa en el mazo. */
  propioDesde?: string;
  /** Los accesorios que le sumó la persona. Aparte de `garmentIds`: no cambian el match, las preferencias ni los repetidos. Sin valor, ninguno. */
  accesorioIds?: string[];
}
