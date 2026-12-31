import { ALTO_MINIMO, altoDelLienzo, altosDeFilas, BORDE, MARGEN_VERTICAL } from './medidasDelLienzo';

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

it('en un iPhone chico se queda con casi todo el alto, y con letra grande no baja del mínimo', () => {
  const libre = 667 - 68 - 70; // sin la barra de arriba ni los botones
  expect(altoDelLienzo(libre, 1) / libre).toBeGreaterThan(0.8);
  expect(altoDelLienzo(libre, 1.5)).toBeLessThan(altoDelLienzo(libre, 1));
  expect(altoDelLienzo(libre, 3.1)).toBe(ALTO_MINIMO);
});
