import { CALZADO_TIPOS, type ZonaDeLook } from '../../domain/entities/Garment';
import { STYLE_IDS } from '../../domain/entities/StyleReference';
import { CALZADO_SHAPES, GENERIC_SHAPES, silhouetteBox, silhouetteShape, STYLE_SHAPES } from './silhouetteShapes';

const ZONES: ZonaDeLook[] = ['torso', 'piernas', 'pies'];

describe('silhouetteShape', () => {
  it.each(STYLE_IDS)('%s tiene silueta propia de arriba, abajo y calzado', (styleId) => {
    for (const zone of ZONES) {
      const { shape, generic } = silhouetteShape(zone, styleId);
      expect(generic).toBe(false);
      expect(shape).toBe(STYLE_SHAPES[styleId][zone]);
      expect(shape.main).not.toBe('');
    }
  });

  it('sin estilo usa la silueta genérica', () => {
    for (const zone of ZONES) {
      expect(silhouetteShape(zone)).toEqual({ shape: GENERIC_SHAPES[zone], generic: true });
      expect(silhouetteShape(zone, null).generic).toBe(true);
    }
  });

  it('los calzados son solo contorno', () => {
    for (const styleId of STYLE_IDS) expect(STYLE_SHAPES[styleId].pies.det).toBe('');
  });

  it('arriba y abajo ocupan el mismo cuadro que la genérica', () => {
    for (const styleId of STYLE_IDS) {
      for (const zone of ['torso', 'piernas'] as const) {
        expect(silhouetteBox(STYLE_SHAPES[styleId][zone], zone, 0.56)).toEqual(silhouetteBox(GENERIC_SHAPES[zone], zone, 0.56));
      }
    }
  });
});

describe('CALZADO_SHAPES', () => {
  it('cada tipo de calzado tiene su forma y son todas distintas', () => {
    const outlines = CALZADO_TIPOS.map((tipo) => CALZADO_SHAPES[tipo].main);
    for (const outline of outlines) expect(outline).toMatch(/^M.+Z$/);
    expect(new Set(outlines).size).toBe(CALZADO_TIPOS.length);
  });
});
