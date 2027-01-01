import type { Garment } from '../../domain/entities/Garment';
import { nombreDePrenda } from '../garmentForm/nombreDePrenda';

/** "Con 3 accesorios." */
export const conCuantosAccesorios = (cuantos: number): string => `Con ${cuantos} ${cuantos === 1 ? 'accesorio' : 'accesorios'}.`;

/** "Con gorra, lentes y medias". null = no lleva ninguno. */
export function conAccesorios(accesorios: readonly Garment[]): string | null {
  const nombres = accesorios.map(({ subtipo }) => nombreDePrenda(subtipo).nombre);
  const ultimo = nombres.pop();
  if (ultimo === undefined) return null;
  return `Con ${nombres.length > 0 ? `${nombres.join(', ')} y ${ultimo}` : ultimo}`;
}
