import { fondoDesdePixeles } from './FondoDeFoto';

const LADO = 48;
type Pixel = readonly [number, number, number, number?];

/** Una foto de LADO × LADO, con el color que diga `pintar` en cada punto. */
function foto(pintar: (x: number, y: number) => Pixel): Uint8Array {
  const pixels = new Uint8Array(LADO * LADO * 4);
  for (let y = 0; y < LADO; y++) {
    for (let x = 0; x < LADO; x++) {
      const [r, g, b, a = 255] = pintar(x, y);
      pixels.set([r, g, b, a], (y * LADO + x) * 4);
    }
  }
  return pixels;
}
const alMedio = (x: number, y: number) => x > 10 && x < 38 && y > 6 && y < 42;
const fondoDe = (pintar: (x: number, y: number) => Pixel) => fondoDesdePixeles(foto(pintar), LADO, LADO);

describe('fondoDesdePixeles', () => {
  it('reconoce un fondo blanco y uno gris claro, y qué tan claros son', () => {
    expect(fondoDe((x, y) => (alMedio(x, y) ? [30, 30, 40] : [255, 255, 255]))).toEqual({ tipo: 'claro', luz: 1 });
    expect(fondoDe((x, y) => (alMedio(x, y) ? [30, 30, 40] : [224, 226, 228]))).toEqual({ tipo: 'claro', luz: 0.88 });
  });

  it('una sombra suave en una esquina o la prenda que llega abajo no lo cambian', () => {
    const conSombra = fondoDe((x, y) => (alMedio(x, y) ? [180, 40, 40] : x + y > 80 ? [205, 205, 208] : [245, 245, 246]));
    expect(conSombra).toMatchObject({ tipo: 'claro' });
    expect(fondoDe((x, y) => (x > 14 && x < 34 && y > 6 ? [40, 60, 110] : [250, 250, 250]))).toEqual({ tipo: 'claro', luz: 0.98 });
  });

  it('un piso, una pared de color o un beige no son un fondo claro', () => {
    for (const color of [[120, 90, 60], [150, 150, 150], [236, 214, 180], [200, 225, 250]] as const) {
      expect(fondoDe((x, y) => (alMedio(x, y) ? [255, 255, 255] : color))).toEqual({ tipo: 'otro' });
    }
    // Mitad pared blanca y mitad cama azul.
    expect(fondoDe((_, y) => (y < 24 ? [250, 250, 250] : [60, 80, 140]))).toEqual({ tipo: 'otro' });
  });

  it('una foto sin fondo es transparente, aunque la prenda sea blanca', () => {
    expect(fondoDe((x, y) => (alMedio(x, y) ? [255, 255, 255, 255] : [255, 255, 255, 0]))).toEqual({ tipo: 'transparente' });
  });
});
