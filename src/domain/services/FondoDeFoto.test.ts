import { fondoDesdePixeles, medirPrenda } from './FondoDeFoto';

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

describe('medirPrenda', () => {
  const medir = (pintar: (x: number, y: number) => Pixel) => medirPrenda(foto(pintar), LADO, LADO);
  /** El rectángulo que tiene que dar una prenda que va de `desde` a `hasta` (sin incluirlo), con un punto de más por lado. */
  const entre = ([x, y]: [number, number], [hastaX, hastaY]: [number, number]) => ({
    x: expect.closeTo((x - 1) / LADO),
    y: expect.closeTo((y - 1) / LADO),
    ancho: expect.closeTo((hastaX - x + 2) / LADO),
    alto: expect.closeTo((hastaY - y + 2) / LADO),
  });

  it('una prenda centrada', () => {
    expect(medir((x, y) => (alMedio(x, y) ? [30, 30, 40] : [255, 255, 255]))).toEqual(entre([11, 7], [38, 42]));
  });

  it('una pegada a un borde llega hasta ese borde, y no más allá', () => {
    const medida = medir((x, y) => (x > 14 && x < 34 && y > 6 ? [40, 60, 110] : [250, 250, 250]))!;
    expect(medida.y + medida.alto).toBe(1);
    expect(medida).toMatchObject({ x: expect.closeTo(14 / LADO), y: expect.closeTo(6 / LADO) });
  });

  it('una clara sobre blanco: si se distingue se mide entera; si no, no se recorta', () => {
    expect(medir((x, y) => (alMedio(x, y) ? [243, 242, 240] : [255, 255, 255]))).toEqual(entre([11, 7], [38, 42]));
    // No se ve el contorno, solo el logo: recortar por ahí cortaría la remera.
    const soloElLogo = medir((x, y) => (x > 20 && x < 28 && y > 15 && y < 22 ? [20, 20, 20] : alMedio(x, y) ? [252, 252, 252] : [255, 255, 255]));
    expect(soloElLogo).toBeNull();
    // Con una estampa grande tampoco: se mide la remera, aunque apenas se separe del fondo.
    const conEstampa = medir((x, y) => (x > 14 && x < 34 && y > 12 && y < 36 ? [20, 20, 20] : alMedio(x, y) ? [248, 248, 248] : [255, 255, 255]));
    expect(conEstampa).toEqual(entre([11, 7], [38, 42]));
  });

  it('sin prenda, con un punto suelto o con la prenda en toda la foto no hay medida', () => {
    expect(medir(() => [250, 250, 250])).toBeNull();
    expect(medir((x, y) => (x === 20 && y === 20 ? [0, 0, 0] : [250, 250, 250]))).toBeNull();
    expect(medir((x, y) => (x === y || x === LADO - 1 - y || (x % 47 === 0 && y > 20 && y < 24) ? [90, 90, 90] : [250, 250, 250]))).toBeNull();
  });
});
