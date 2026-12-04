import type { Outfit } from '../../domain/entities/Outfit';
import { hexToHsl } from '../../domain/services/colorHarmony';
import { accentGroups, isFashionNeutral } from '../../domain/services/outfitPalette';

/** "Rojo + neutros", "Rojo + Azul" o "Neutros". Cuenta los acentos de los colores secundarios (el rojo de unas zapatillas). */
export function paletteLabel(outfit: Outfit): string {
  const names = [...new Set(accentGroups(outfit.garments).map((group) => group.color.name))];
  if (names.length === 0) return 'Neutros';
  const hasNeutrals = outfit.garments.some((garment) => isFashionNeutral(hexToHsl(garment.colorHex)));
  return hasNeutrals ? [...names, 'neutros'].join(' + ') : names.join(' + ');
}
