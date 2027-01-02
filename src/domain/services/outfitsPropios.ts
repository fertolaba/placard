import type { SavedOutfit } from '../entities/SavedOutfit';
import { outfitKey } from './outfitPreferences';

/** Lo más largo que puede ser el nombre de un outfit armado a mano. */
export const MAX_NOMBRE_DE_OUTFIT = 40;

export const esPropio = (outfit: SavedOutfit): boolean => outfit.propioDesde !== undefined;

/**
 * El que ya tiene justo esas prendas, venga de donde venga; `exceptoId` es el que se está editando. Si ese ya las tenía,
 * no hay repetido: cambiarle solo el nombre siempre se puede, aunque la misma combinación esté también en una variante.
 */
export function guardadoConEstasPrendas(
  guardados: readonly SavedOutfit[],
  garmentIds: readonly string[],
  exceptoId?: string,
): SavedOutfit | null {
  const clave = outfitKey(garmentIds);
  const iguales = guardados.filter((outfit) => outfitKey(outfit.garmentIds) === clave);
  return iguales.some((outfit) => outfit.id === exceptoId) ? null : (iguales[0] ?? null);
}

/**
 * El que ya tiene esa ropa, al armar uno nuevo. `desdeId` es el guardado con el que se abrió: si es esa misma ropa, es él, aunque haya
 * otro igual.
 */
export const guardadoConEsaRopa = (guardados: readonly SavedOutfit[], garmentIds: readonly string[], desdeId?: string): SavedOutfit | null =>
  guardadoConEstasPrendas(guardados.filter(({ id }) => id === desdeId), garmentIds) ?? guardadoConEstasPrendas(guardados, garmentIds);

/**
 * Si a un guardado con esa misma ropa hay que cambiarle los accesorios. No elegir ninguno solo cuenta si se abrió desde ese guardado,
 * porque ahí se los sacaron: si se armó de cero, no se le borran los suyos.
 */
export function cambianLosAccesorios(suyos: readonly string[], elegidos: readonly string[], abiertoDesdeEse: boolean): boolean {
  if (elegidos.length === 0 && !abiertoDesdeEse) return false;
  return suyos.length !== elegidos.length || elegidos.some((id) => !suyos.includes(id));
}

/** El que la persona ya armó con esas prendas: guardarlas también desde "Por estilo" lo dejaría dos veces. */
export const propioConEstasPrendas = (guardados: readonly SavedOutfit[], garmentIds: readonly string[]): SavedOutfit | null =>
  guardadoConEstasPrendas(guardados.filter(esPropio), garmentIds);

// Una letra como la ve la persona: con sus tildes sueltas. Las banderas y los emojis compuestos (familias, tonos de piel) van enteros.
const LETRA = /(?:\p{RI}\p{RI}|[^])(?:[\p{M}\p{EMod}\u{E0020}-\u{E007F}]|\u200D[^]?)*/gu;

/** El nombre como se guarda: sin espacios de sobra y con MAX_NOMBRE_DE_OUTFIT letras como máximo. Puede quedar vacío. */
export function nombreDeOutfit(texto: string): string {
  const letras = texto.replace(/\s+/g, ' ').trim().match(LETRA) ?? [];
  return letras.slice(0, MAX_NOMBRE_DE_OUTFIT).join('').trim();
}
