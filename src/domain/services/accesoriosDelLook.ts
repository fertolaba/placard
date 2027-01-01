import { isSubtipoDe, LUGAR_DE_ACCESORIO, LUGARES_DE_ACCESORIO, type Garment, type LugarDeAccesorio } from '../entities/Garment';
import type { SavedOutfit } from '../entities/SavedOutfit';
import { tipoDeGarment } from './tipoDePrenda';

/** Los accesorios de un look: uno por lugar, aparte de la ropa. No cambian el match, las preferencias ni los repetidos. */
export type AccesoriosElegidos = Partial<Record<LugarDeAccesorio, string>>;

const LUGARES: Partial<Record<string, LugarDeAccesorio>> = LUGAR_DE_ACCESORIO;

/** null = no es un accesorio, o no tiene subtipo y no se sabe dónde va. */
export const lugarDeAccesorio = ({ category, subtipo }: Garment): LugarDeAccesorio | null =>
  category === 'accesorio' && isSubtipoDe(category, subtipo) ? (LUGARES[subtipo] ?? null) : null;

/** El primero de cada lugar, de la cabeza al bolso: nunca dos del mismo. */
export const unoPorLugar = (garments: readonly Garment[]): Garment[] =>
  LUGARES_DE_ACCESORIO.flatMap((lugar) => garments.find((garment) => lugarDeAccesorio(garment) === lugar) ?? []);

/** Los de un guardado que siguen en el placard. Uno borrado desaparece, sin dejar el look incompleto; los viejos no tienen ninguno. */
export const accesoriosDelGuardado = ({ accesorioIds = [] }: SavedOutfit, placard: ReadonlyMap<string, Garment>): Garment[] =>
  unoPorLugar(accesorioIds.flatMap((id) => placard.get(id) ?? []));

/** Los elegidos, como prendas. El que ya no está en el placard, o cambió de lugar, no va. */
export const accesoriosElegidos = (elegidos: AccesoriosElegidos, placard: readonly Garment[]): Garment[] =>
  unoPorLugar(placard.filter((garment) => {
    const lugar = lugarDeAccesorio(garment);
    return lugar !== null && elegidos[lugar] === garment.id;
  }));

/** Con un pantalón largo, las medias casi no se ven. Si no se sabe qué es, no se dice nada. */
export function tapaLasMedias(abajo: Garment): boolean {
  if (abajo.category !== 'abajo') return false;
  const tipo = tipoDeGarment(abajo);
  return tipo !== null && tipo !== 'short';
}
