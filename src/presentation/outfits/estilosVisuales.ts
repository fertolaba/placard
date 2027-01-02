import { DAY_TOKENS } from '../../core/theme/palettes';
import { contrastRatio } from '../../core/utils/color';
import type { ZonaDeLook } from '../../domain/entities/Garment';
import type { StyleId } from '../../domain/entities/StyleReference';

/** Cómo se ve cada estilo en "Por estilo". Qué prendas entran lo sigue decidiendo styleCatalog: nada de esto cambia el matching. */
export interface EstiloVisual {
  frase: string;
  papel: string; // el fondo de la carta: claro en los dos modos
  etiquetas: Record<ZonaDeLook, string>; // el color de la etiqueta de la pieza que falta en cada zona
}

export const ESTILOS_VISUALES: Record<StyleId, EstiloVisual> = {
  streetwear: {
    frase: 'Prendas holgadas y cómodas, con zapatillas claras.',
    papel: '#F7F4EF',
    etiquetas: { torso: '#26262B', piernas: '#8A8D91', pies: '#E4DED2' },
  },
  'old-money': {
    frase: 'Clásico y prolijo, en tonos claros y neutros.',
    papel: '#FAF4E6',
    etiquetas: { torso: '#E6DBC4', piernas: '#B89870', pies: '#3A2A22' },
  },
  y2k: {
    frase: 'Baggy, remeras oversize y colores vivos de los 2000.',
    papel: '#F6F1F8',
    etiquetas: { torso: '#E59BC4', piernas: '#9CC6E8', pies: '#C9CCD1' },
  },
  techwear: {
    frase: 'Táctico y minimalista, sin estampas llamativas.',
    papel: '#F1F2F0',
    etiquetas: { torso: '#1A1A1D', piernas: '#55555B', pies: '#8E8E93' },
  },
  blokecore: {
    frase: 'Camiseta de fútbol con jean y zapatillas clásicas.',
    papel: '#F2F5F9',
    etiquetas: { torso: '#C8102E', piernas: '#1F3A93', pies: '#D9DDE5' },
  },
};

/** El color del texto sobre una etiqueta: el que más se lee de los dos del lienzo, que son iguales de día y de noche. */
export function textoSobreEtiqueta(etiqueta: string): string {
  const { lienzo: claro, lienzoTexto: oscuro } = DAY_TOKENS;
  return contrastRatio(claro, etiqueta) > contrastRatio(oscuro, etiqueta) ? claro : oscuro;
}
