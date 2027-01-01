import { ALTO_DEL_TEXTO, ALTO_MINIMO, SEPARACION } from '../armar/medidasDelLienzo';
import { ALTO_DE_MINIATURA, altoDeLaOpcion, anchoDeMiniatura, ENTRE_MINIATURAS } from './medidasDeCombinar';

const LADOS = 16 * 2;

it.each([
  ['375 × 667', 375, 667 - 68 - 70], // sin la barra de arriba ni los botones
  ['390 × 844', 390, 844 - 95 - 92],
  ['430 × 932', 430, 932 - 107 - 92],
])('en un iPhone de %s entra todo sin deslizar, y el lienzo se queda con más de la mitad', (_, anchoDePantalla, libre) => {
  const alto = altoDeLaOpcion(libre, 1, true);
  expect(alto + SEPARACION * 2 + ALTO_DEL_TEXTO + ALTO_DE_MINIATURA + SEPARACION).toBeLessThanOrEqual(libre);
  expect(alto / libre).toBeGreaterThan(0.6);

  const ancho = anchoDeMiniatura(anchoDePantalla - LADOS);
  expect(ancho).toBeGreaterThanOrEqual(44);
  expect(ancho * 5 + ENTRE_MINIATURAS * 4).toBeLessThanOrEqual(anchoDePantalla - LADOS);
});

it('sin miniaturas ese lugar es del lienzo, y con letra grande no baja del mínimo', () => {
  expect(altoDeLaOpcion(657, 1, false)).toBe(altoDeLaOpcion(657, 1, true) + ALTO_DE_MINIATURA + SEPARACION);
  expect(altoDeLaOpcion(529, 2, true)).toBe(ALTO_MINIMO);
});
