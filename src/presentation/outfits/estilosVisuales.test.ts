import { contrastRatio } from '../../core/utils/color';
import { STYLE_IDS } from '../../domain/entities/StyleReference';
import { ESTILOS_VISUALES, textoSobreEtiqueta } from './estilosVisuales';
import { STYLE_ZONES } from './styleVariants';

const ETIQUETAS = STYLE_IDS.flatMap((id) => STYLE_ZONES.map((zona) => [id, zona, ESTILOS_VISUALES[id].etiquetas[zona]] as const));

it('son 15 etiquetas: tres por estilo', () => expect(ETIQUETAS).toHaveLength(15));

it.each(ETIQUETAS)('el texto se lee sobre la etiqueta de %s, %s (%s)', (_id, _zona, color) => {
  expect(contrastRatio(textoSobreEtiqueta(color), color)).toBeGreaterThanOrEqual(4.5);
});

it('texto claro sobre la camiseta roja de Blokecore y oscuro sobre las zapatillas claras de Streetwear', () => {
  expect(textoSobreEtiqueta(ESTILOS_VISUALES.blokecore.etiquetas.torso)).toBe('#FFFBF6');
  expect(textoSobreEtiqueta(ESTILOS_VISUALES.streetwear.etiquetas.pies)).toBe('#2B1810');
});
