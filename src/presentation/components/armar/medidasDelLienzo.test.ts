import type { BodyZone } from '../../../domain/entities/Garment';
import {
  AIRE_DE_MINIATURA,
  ALTO_DE_CASILLERO,
  ALTO_DEL_TEXTO_DE_ARMAR,
  ALTO_MINIMO,
  ALTO_MINIMO_DE_ARMAR,
  altoDelLienzo,
  altoDelLienzoDeArmar,
  altosDeFilas,
  BORDE,
  cuadrosDeMiniatura,
  MARGEN_DE_MINIATURA,
  MARGEN_VERTICAL,
  SEPARACION,
} from './medidasDelLienzo';

it('arriba 40 %, abajo 38 % y calzado 22 %, sin superponerse', () => {
  for (const alto of [ALTO_MINIMO, 433, 640]) {
    const { arriba, abajo, calzado } = altosDeFilas(alto);
    const adentro = alto - (BORDE + MARGEN_VERTICAL) * 2;
    expect(arriba + abajo + calzado).toBe(adentro);
    expect(arriba / adentro).toBeCloseTo(0.4, 1);
    expect(abajo / adentro).toBeCloseTo(0.38, 1);
    expect(calzado).toBeGreaterThanOrEqual(44); // entra el candado
  }
});

it('sin calzado, las otras dos se reparten todo el alto', () => {
  for (const alto of [ALTO_MINIMO, 433, 640]) {
    const conCalzado = altosDeFilas(alto);
    const { arriba, abajo, calzado } = altosDeFilas(alto, false);
    expect(calzado).toBe(0);
    expect(arriba + abajo).toBe(alto - (BORDE + MARGEN_VERTICAL) * 2);
    expect(arriba).toBeGreaterThan(conCalzado.arriba);
    expect(abajo).toBeGreaterThan(conCalzado.abajo);
  }
});

describe('la miniatura', () => {
  const pares: BodyZone[][] = [['piernas', 'pies'], ['torso', 'pies'], ['torso', 'piernas'], ['torso'], ['piernas']];

  it('parada, una arriba de la otra; cuadrada o ancha, una al lado de la otra', () => {
    expect(cuadrosDeMiniatura(['piernas', 'pies'], 64, 88).apiladas).toBe(true);
    expect(cuadrosDeMiniatura(['piernas', 'pies'], 72, 72).apiladas).toBe(false);
    expect(cuadrosDeMiniatura(['piernas', 'pies'], 96, 72).apiladas).toBe(false);
  });

  it('las prendas entran sin tocarse', () => {
    for (const zonas of pares) {
      for (const [ancho, alto] of [[64, 64], [64, 88], [80, 104], [96, 72], [96, 128]]) {
        const { apiladas, cuadros } = cuadrosDeMiniatura(zonas, ancho, alto);
        const suma = (medidas: number[]) => medidas.reduce((a, b) => a + b, AIRE_DE_MINIATURA * (medidas.length - 1));
        const [anchos, altos] = [cuadros.map((cuadro) => cuadro.ancho), cuadros.map((cuadro) => cuadro.alto)];
        expect(apiladas ? Math.max(...anchos) : suma(anchos)).toBeLessThanOrEqual(ancho - MARGEN_DE_MINIATURA * 2);
        expect(apiladas ? suma(altos) : Math.max(...altos)).toBeLessThanOrEqual(alto - MARGEN_DE_MINIATURA * 2);
        expect(Math.min(...anchos, ...altos)).toBeGreaterThanOrEqual(24);
      }
    }
  });
});

it('en una miniatura de 66×96 entran tres prendas, una arriba de la otra', () => {
  const { apiladas, cuadros } = cuadrosDeMiniatura(['torso', 'piernas', 'pies'], 66, 96);
  expect(apiladas).toBe(true);
  expect(cuadros).toHaveLength(3);
  const [arriba, abajo, calzado] = cuadros.map(({ alto }) => alto);
  expect(arriba + abajo + calzado + AIRE_DE_MINIATURA * 2).toBeLessThanOrEqual(96 - MARGEN_DE_MINIATURA * 2);
  expect(arriba).toBe(abajo);
  expect(calzado).toBeLessThan(abajo);
  expect(calzado).toBeGreaterThanOrEqual(20);
  for (const { ancho } of cuadros) expect(ancho).toBeLessThanOrEqual(66 - MARGEN_DE_MINIATURA * 2);
});

it('en un iPhone chico, el lienzo de armar, los casilleros y el texto entran sin deslizar', () => {
  const libre = 667 - 68 - 70;
  const lienzo = altoDelLienzoDeArmar(libre, 1);
  expect(lienzo).toBeGreaterThan(ALTO_MINIMO_DE_ARMAR);
  expect(lienzo + ALTO_DE_CASILLERO + ALTO_DEL_TEXTO_DE_ARMAR + SEPARACION * 3).toBeLessThanOrEqual(libre);
  expect(altosDeFilas(ALTO_MINIMO_DE_ARMAR).calzado).toBeGreaterThanOrEqual(44); // entra el candado
});

it('en un iPhone chico se queda con casi todo el alto, y con letra grande no baja del mínimo', () => {
  const libre = 667 - 68 - 70; // sin la barra de arriba ni los botones
  expect(altoDelLienzo(libre, 1) / libre).toBeGreaterThan(0.8);
  expect(altoDelLienzo(libre, 1.5)).toBeLessThan(altoDelLienzo(libre, 1));
  expect(altoDelLienzo(libre, 3.1)).toBe(ALTO_MINIMO);
});
