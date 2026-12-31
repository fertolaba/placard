import type { LookRecreado } from '../../domain/entities/LookRecreado';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';

/**
 * Lo que se guarda de "Tu versión": las prendas que hay, sin las que faltan. El id sale de ellas, igual que en el mazo: el mismo
 * look no queda dos veces. null = no hay ninguna.
 */
export function lookParaGuardar({ prendas }: LookRecreado, referente: string): SavedOutfit | null {
  const garmentIds = prendas.flatMap(({ garment }) => (garment ? [garment.id] : []));
  return garmentIds.length === 0 ? null : { id: garmentIds.join('-'), garmentIds, styleId: null, referente };
}
