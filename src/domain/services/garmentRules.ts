import { normalizeSeasons } from '../entities/Season';
import { isFormalidad } from '../entities/Formality';
import {
  esCategoriaDeRopa,
  GARMENT_CUTS,
  isCalzadoTipo,
  isEstampado,
  isMaterial,
  isSubtipoDe,
  isZonaDeColor,
  MAX_SECONDARY_COLORS,
  type ColorSecundario,
  type NewGarment,
  type ZonaDeColor,
} from '../entities/Garment';

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/** Los colores secundarios limpios: con formato válido, sin repetir, sin el dominante y como mucho MAX_SECONDARY_COLORS. */
export function normalizeSecondaryColors(colors: readonly ColorSecundario[], dominantHex: string): ColorSecundario[] {
  const seen = new Set([dominantHex.toUpperCase()]);
  const result: ColorSecundario[] = [];
  for (const color of colors) {
    const hex = color.hex.toUpperCase();
    if (!HEX_COLOR.test(hex) || color.name.trim() === '' || seen.has(hex)) continue;
    seen.add(hex);
    result.push({ name: color.name.trim(), hex, ...(isZonaDeColor(color.zona) && { zona: color.zona }) });
    if (result.length === MAX_SECONDARY_COLORS) break;
  }
  return result;
}

/** Le suma la zona (por hex) a los secundarios que todavía no la tienen. No agrega, saca ni cambia colores, ni una zona ya puesta. */
export function conZonas<T extends { hex?: unknown; zona?: unknown }>(colors: readonly T[], zonas: ReadonlyMap<string, ZonaDeColor>): T[] {
  return colors.map((color) => {
    const zona = typeof color.hex === 'string' ? zonas.get(color.hex.toUpperCase()) : undefined;
    return zona === undefined || isZonaDeColor(color.zona) ? color : { ...color, zona };
  });
}

/** La zona de cada color que la tiene, por hex, para pasársela a conZonas. */
export const zonasDe = (colors: readonly ColorSecundario[]): ReadonlyMap<string, ZonaDeColor> =>
  new Map(colors.flatMap(({ hex, zona }) => (zona ? [[hex.toUpperCase(), zona] as const] : [])));

/** Reglas de negocio de una prenda: devuelve los datos limpios o lanza un error con el motivo. */
export function normalizeGarmentData<T extends Omit<NewGarment, 'photoRef'>>(input: T): T {
  const name = input.name.trim();
  if (name === '') throw new Error('La prenda necesita un nombre.');
  if (name.length > 40) throw new Error('El nombre puede tener hasta 40 caracteres.');
  if (!HEX_COLOR.test(input.colorHex)) throw new Error('El color tiene que tener el formato #RRGGBB.');
  const seasons = normalizeSeasons(input.seasons ?? []);
  if (seasons.length === 0) throw new Error('Elegí al menos una época del año.');
  // Un corte que no corresponde a la categoría (por ejemplo "baggy" en una remera) no se guarda.
  const corte = input.corte !== undefined && GARMENT_CUTS[input.category].includes(input.corte) ? input.corte : undefined;
  const secondaryColors = normalizeSecondaryColors(input.secondaryColors ?? [], input.colorHex);
  // El tipo de calzado solo se guarda en calzado; si la prenda cambió de categoría, se descarta.
  const calzadoTipo = input.category === 'calzado' && isCalzadoTipo(input.calzadoTipo) ? input.calzadoTipo : undefined;
  const estampado = isEstampado(input.estampado) ? input.estampado : undefined; // un valor fuera de la lista no se guarda
  const formalidad = isFormalidad(input.formalidad) ? input.formalidad : undefined;
  // El subtipo es de una sola categoría: si la prenda cambió de categoría, se descarta.
  const subtipo = isSubtipoDe(input.category, input.subtipo) ? input.subtipo : undefined;
  const material = esCategoriaDeRopa(input.category) && isMaterial(input.material) ? input.material : undefined;
  return { ...input, name, seasons, corte, calzadoTipo, estampado, formalidad, subtipo, material, secondaryColors };
}