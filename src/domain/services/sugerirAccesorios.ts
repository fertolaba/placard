import { CATEGORY_ZONE, type Garment, type LugarDeAccesorio } from '../entities/Garment';
import { lugarDeAccesorio, tapaLasMedias, unoPorLugar } from './accesoriosDelLook';
import { colorNamed } from './garmentColors';
import { ordenarAccesorios } from './ordenarAccesorios';
import { grupoDeColor } from './outfitPalette';

/** Más de dos recargan el look. A mano se pueden sumar los cuatro. */
export const MAX_SUGERIDOS = 2;

const esNeutro = ({ colorName, colorHex }: Garment): boolean => grupoDeColor(colorNamed(colorName)?.hex ?? colorHex) === 'neutro';
const esDeVestir = ({ classic, formalidad }: Garment): boolean => classic || formalidad === 'clasico';

function vaConElLook(accesorio: Garment, lugar: LugarDeAccesorio, look: readonly Garment[]): boolean {
  if (!look.every((prenda) => prenda.seasons.some((epoca) => accesorio.seasons.includes(epoca)))) return false;
  if (lugar === 'medias') {
    const abajo = look.find(({ category }) => CATEGORY_ZONE[category] === 'piernas');
    return abajo !== undefined && !tapaLasMedias(abajo) && !look.some(({ subtipo }) => subtipo === 'sandalia');
  }
  return (lugar !== 'cabeza' && accesorio.subtipo !== 'rinonera') || !look.some(esDeVestir);
}

/**
 * Los accesorios de cada idea del mazo, en su orden. Primero los que repiten un color, después los neutros; uno de otro color, solo si toda
 * la ropa es neutra. Como mucho dos, de lugares distintos y uno solo llamativo. Si empatan, el que menos salió hasta esa idea.
 * No cambian el match ni qué ideas salen. El que no tiene tipo no se sugiere: no se sabe dónde va.
 */
export function sugerirAccesorios(looks: readonly (readonly Garment[])[], placard: readonly Garment[]): Garment[][] {
  const accesorios = placard.filter((garment) => lugarDeAccesorio(garment) !== null);
  const veces = new Map<string, number>();
  return looks.map((look) => {
    const todoNeutro = look.every(esNeutro);
    const sirven = accesorios.filter((accesorio) => vaConElLook(accesorio, lugarDeAccesorio(accesorio)!, look));
    const orden = ordenarAccesorios(sirven, look)
      .map(({ accesorio, motivo }) => ({ accesorio, nivel: motivo.startsWith('Repite') ? 0 : motivo === 'Va con todo' ? 1 : 2 }))
      .filter(({ nivel }) => nivel < 2 || todoNeutro)
      .sort((a, b) => a.nivel - b.nivel || (veces.get(a.accesorio.id) ?? 0) - (veces.get(b.accesorio.id) ?? 0));
    const elegidos: Garment[] = [];
    for (const { accesorio } of orden) {
      if (elegidos.length === MAX_SUGERIDOS) break;
      if (elegidos.some((otro) => lugarDeAccesorio(otro) === lugarDeAccesorio(accesorio))) continue;
      if (!esNeutro(accesorio) && elegidos.some((otro) => !esNeutro(otro))) continue;
      elegidos.push(accesorio);
      veces.set(accesorio.id, (veces.get(accesorio.id) ?? 0) + 1);
    }
    return unoPorLugar(elegidos);
  });
}
