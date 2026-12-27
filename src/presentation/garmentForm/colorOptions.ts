import { GARMENT_COLORS, type GarmentColor } from '../../domain/services/garmentColors';

export const FREQUENT_COUNT = 12;

const FREQUENT_NAMES = [
  'Negro', 'Blanco', 'Gris', 'Beige', 'Marrón', 'Azul marino',
  'Azul denim', 'Celeste', 'Verde oliva', 'Rojo', 'Bordó', 'Rosa',
];
const FREQUENT = GARMENT_COLORS.filter((color) => FREQUENT_NAMES.includes(color.name)).sort(
  (a, b) => FREQUENT_NAMES.indexOf(a.name) - FREQUENT_NAMES.indexOf(b.name),
);

/** Los de `extras` que no están en la lista, sin repetir (un tono leído de la foto, o el de una prenda ya guardada). */
function missingFrom(list: readonly GarmentColor[], extras: readonly (GarmentColor | null)[]): GarmentColor[] {
  const seen = new Set(list.map((color) => color.hex.toLowerCase()));
  return extras.filter((color): color is GarmentColor => {
    if (color === null || seen.has(color.hex.toLowerCase())) return false;
    seen.add(color.hex.toLowerCase());
    return true;
  });
}

/** La paleta completa, con los colores propios de la prenda primero. */
export const allColors = (...extras: (GarmentColor | null)[]): GarmentColor[] => [
  ...missingFrom(GARMENT_COLORS, extras),
  ...GARMENT_COLORS,
];

/** Los 12 más usados. El elegido está siempre, y `opened` (el que tenía al abrir la hoja) no desaparece al probar otro. */
export function frequentColors(selected: GarmentColor | null, opened: GarmentColor | null): GarmentColor[] {
  const extras = missingFrom(FREQUENT, [opened, selected]);
  const list = [...FREQUENT];
  while (list.length + extras.length > FREQUENT_COUNT) {
    const last = list.findLastIndex((color) => color.hex !== selected?.hex && color.hex !== opened?.hex);
    list.splice(last, 1);
  }
  return [...extras, ...list];
}
