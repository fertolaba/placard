import { contrastRatio } from '../utils/color';
import { ON_PHOTO, PHOTO_SCRIM } from './palettes';

/** El color que se ve al poner uno translúcido (#RRGGBBAA) sobre otro (#RRGGBB). */
function sobre(translucido: string, fondo: string): string {
  const canal = (hex: string, inicio: number) => parseInt(hex.slice(inicio, inicio + 2), 16);
  const alfa = canal(translucido, 7) / 255;
  const mezcla = [1, 3, 5].map((inicio) => Math.round(canal(translucido, inicio) * alfa + canal(fondo, inicio) * (1 - alfa)));
  return `#${mezcla.map((valor) => valor.toString(16).padStart(2, '0')).join('')}`;
}

describe('texto sobre una foto', () => {
  it.each(['#FFFFFF', '#000000', '#FFE14D', '#E8DFCB', '#7FB2E5'])('se lee aunque la foto sea %s', (foto) => {
    expect(contrastRatio(ON_PHOTO, sobre(PHOTO_SCRIM, foto))).toBeGreaterThanOrEqual(4.5);
  });
});
