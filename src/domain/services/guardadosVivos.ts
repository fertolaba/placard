import type { SavedOutfit } from '../entities/SavedOutfit';

/**
 * Un guardado está vivo mientras le quede alguna prenda en el placard. Es la misma regla para mostrarlo, para contarlo y para no
 * borrarlo: si cada una tuviera la suya, el corazón de Outfits y Guardados volverían a decir números distintos.
 * Los accesorios no cuentan: uno al que solo le quedan esos está vacío.
 */
export const tienePrendaViva = ({ garmentIds }: SavedOutfit, placard: { has(id: string): boolean }): boolean =>
  garmentIds.some((id) => placard.has(id));
