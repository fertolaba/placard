import { cuadrosDelCollage, type Cuadro } from './cuadrosDelCollage';

const ALTO = 190;
const combinaciones = Array.from({ length: 32 }, (_, n) => ({
  cabeza: (n & 1) > 0,
  lentes: (n & 2) > 0,
  medias: (n & 4) > 0,
  bolso: (n & 8) > 0,
  calzado: (n & 16) > 0,
}));

const sePisan = (a: Cuadro, b: Cuadro) => a.x < b.x + b.ancho && b.x < a.x + a.ancho && a.y < b.y + b.alto && b.y < a.y + a.alto;
const seSale = ({ x, y, ancho, alto }: Cuadro, total: number) => x < 0 || y < 0 || ancho <= 0 || alto <= 0 || x + ancho > total || y + alto > ALTO;

it.each([150, 171, 210])('con %i de ancho, ningún cuadro se pisa con otro ni se sale, lleve lo que lleve', (total) => {
  for (const lleva of combinaciones) {
    const cuadros = Object.entries(cuadrosDelCollage(total, ALTO, lleva));
    expect(cuadros).toHaveLength(2 + Object.values(lleva).filter(Boolean).length);
    const mal = cuadros.flatMap(([nombre, cuadro], i) => [
      ...(seSale(cuadro, total) ? [`${nombre} se sale`] : []),
      ...cuadros.slice(i + 1).flatMap(([otro, suyo]) => (sePisan(cuadro, suyo) ? [`${nombre} pisa ${otro}`] : [])),
    ]);
    expect({ lleva, mal }).toEqual({ lleva, mal: [] });
  }
});
