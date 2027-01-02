import { medidasDePorEstilo } from './medidasDePorEstilo';

const IPHONE = { width: 390, height: 844 };
const ESTADO_Y_BARRA = 47 + 83;

it('en 390 son las del diseño', () => {
  const { look, falta, miniatura, hastaLaCarta } = medidasDePorEstilo(IPHONE, ESTADO_Y_BARRA, 1);
  expect(look).toEqual({ ancho: 334, alto: 420, altoFotos: 326 });
  expect(falta).toEqual({ ancho: 358, alto: 482, altoFotos: 350 });
  expect(miniatura).toEqual({ ancho: 64, alto: 90 });
  expect(hastaLaCarta).toBe(178);
});

it.each([
  ['390×844', IPHONE, ESTADO_Y_BARRA],
  ['iPhone SE', { width: 375, height: 667 }, 69],
  ['375×812', { width: 375, height: 812 }, 133],
  ['430×932', { width: 430, height: 932 }, 142],
])('%s: al bajar entran los nombres, la carta entera y el principio de las miniaturas, también con letra grande', (_, ventana, tapado) => {
  for (const letra of [1, 1.3]) {
    const { hastaLaCarta, altoUtil, look, falta } = medidasDePorEstilo(ventana, tapado, letra);
    // En un SE con letra grande las fotos ya están en su mínimo, y asoma un poco menos.
    expect(altoUtil - hastaLaCarta - look.alto).toBeGreaterThanOrEqual(12 + (letra === 1 ? 40 : 30));
    expect(hastaLaCarta + falta.alto).toBeLessThanOrEqual(altoUtil);
  }
});

it('las fotos tienen un mínimo: en un teléfono muy chico la pantalla se desliza', () => {
  const { look, falta } = medidasDePorEstilo({ width: 320, height: 568 }, 69, 3);
  for (const { altoFotos } of [look, falta]) expect(altoFotos).toBe(228);
});
