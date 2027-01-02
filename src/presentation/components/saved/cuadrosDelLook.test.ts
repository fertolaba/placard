import { cuadrosDelLook, type CuadroDelLook, type PiezaDelLook } from './cuadrosDelLook';

const PIEZAS: PiezaDelLook[] = ['arriba', 'abajo', 'calzado', 'cabeza', 'lentes', 'medias', 'bolso'];
const combinaciones = Array.from({ length: 2 ** PIEZAS.length }, (_, n) => new Set(PIEZAS.filter((_pieza, i) => (n >> i) % 2 === 1)));

const sePisan = (a: CuadroDelLook, b: CuadroDelLook) =>
  a.x < b.x + b.ancho && b.x < a.x + a.ancho && a.y < b.y + b.alto && b.y < a.y + a.alto;

it.each([
  [288, 320],
  [343, 320],
  [358, 420],
  [448, 560],
])('en %i×%i, las 128 combinaciones entran sin pisarse', (ancho, alto) => {
  const mal: string[] = [];
  for (const lleva of combinaciones) {
    const cuadros = Object.entries(cuadrosDelLook(ancho, alto, lleva));
    expect(cuadros.map(([pieza]) => pieza).sort()).toEqual([...lleva].sort());
    cuadros.forEach(([pieza, cuadro], i) => {
      const { x, y } = cuadro;
      if (x < 0 || y < 0 || cuadro.ancho <= 0 || cuadro.alto <= 0 || x + cuadro.ancho > ancho || y + cuadro.alto > alto) mal.push(`${pieza} se sale`);
      for (const [otra, suyo] of cuadros.slice(i + 1)) if (sePisan(cuadro, suyo)) mal.push(`${pieza} pisa ${otra} con ${[...lleva].join(', ')}`);
    });
  }
  expect(mal).toEqual([]);
});
