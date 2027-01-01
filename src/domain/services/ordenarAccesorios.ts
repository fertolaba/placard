import type { Garment } from '../entities/Garment';
import { hexToHsl } from './colorHarmony';
import { colorNamed, type GarmentColor } from './garmentColors';
import { grupoDeColor, isNeutralIn } from './outfitPalette';

export interface OpcionDeAccesorio {
  accesorio: Garment;
  motivo: string; // "Repite el verde", "Va con todo" o "Le da color"
}

type Grupo = ReturnType<typeof grupoDeColor>;

/** Por el nombre del color y no por el tono exacto de la foto, que a un bordó lo puede medir como un rosa. */
const grupoDe = ({ name, hex }: GarmentColor): Grupo => grupoDeColor(colorNamed(name)?.hex ?? hex);
const principalDe = ({ colorName, colorHex }: Garment): GarmentColor => ({ name: colorName, hex: colorHex });

/** Los colores de la ropa que se pueden repetir, sin los neutros. El azul de un jean tampoco cuenta: acompaña como un neutro. */
function coloresDelLook(look: readonly Garment[]): { principales: Set<Grupo>; todos: Set<Grupo> } {
  const vivos = (garment: Garment, colores: readonly GarmentColor[]) =>
    colores.flatMap((color) => {
      const grupo = grupoDe(color);
      return grupo === 'neutro' || (grupo === 'azul' && isNeutralIn(garment, hexToHsl(color.hex))) ? [] : [grupo];
    });
  return {
    principales: new Set(look.flatMap((garment) => vivos(garment, [principalDe(garment)]))),
    todos: new Set(look.flatMap((garment) => vivos(garment, [principalDe(garment), ...garment.secondaryColors]))),
  };
}

/** Primero los que repiten un color del look (antes, si es el principal de los dos), después los neutros y al final los que suman otro color. */
export function ordenarAccesorios(accesorios: readonly Garment[], look: readonly Garment[]): OpcionDeAccesorio[] {
  const { principales, todos } = coloresDelLook(look);
  const opciones = accesorios.map((accesorio) => {
    const principal = grupoDe(principalDe(accesorio));
    const repetido = [principal, ...accesorio.secondaryColors.map(grupoDe)].find((grupo) => todos.has(grupo));
    if (repetido) return { accesorio, motivo: `Repite el ${repetido}`, lugar: principales.has(principal) ? 0 : 1 };
    return principal === 'neutro' ? { accesorio, motivo: 'Va con todo', lugar: 2 } : { accesorio, motivo: 'Le da color', lugar: 3 };
  });
  // sort no mueve los que empatan: quedan como vienen del placard.
  return opciones.sort((a, b) => a.lugar - b.lugar).map(({ accesorio, motivo }) => ({ accesorio, motivo }));
}
