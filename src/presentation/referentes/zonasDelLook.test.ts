import { PRENDAS_DE_FOTOS } from '../../data/seed/prendasDeFotos';
import type { LugarDeLook } from '../../domain/entities/PrendaDeFoto';
import { SEPARACION, zonasDelLook, type Cuadro } from './zonasDelLook';

/** Lo que queda para la ropa en una mitad de 165×300 (sin márgenes ni la píldora "Vos"), y uno más grande. */
const LIENZOS = [
  { ancho: 145, alto: 246 },
  { ancho: 330, alto: 520 },
];

const LOOKS = Object.entries(PRENDAS_DE_FOTOS).flatMap(([id, fotos]) =>
  fotos.map((prendas, indice) => [`${id}, foto ${indice + 1}`, prendas.map(({ lugar }) => lugar)] as const),
);

const seTocan = (a: Cuadro, b: Cuadro) =>
  a.x < b.x + b.ancho - 0.001 && b.x < a.x + a.ancho - 0.001 && a.y < b.y + b.alto - 0.001 && b.y < a.y + a.alto - 0.001;

describe('zonasDelLook', () => {
  it.each(LOOKS)('%s: cada prenda tiene su lugar, entera y sin tapar a otra', (_, lugares) => {
    for (const lienzo of LIENZOS) {
      const cuadros = zonasDelLook(lugares, lienzo);
      expect(cuadros).toHaveLength(lugares.length);
      cuadros.forEach((cuadro, indice) => {
        expect(cuadro.x).toBeGreaterThanOrEqual(0);
        expect(cuadro.y).toBeGreaterThanOrEqual(0);
        expect(cuadro.x + cuadro.ancho).toBeLessThanOrEqual(lienzo.ancho + 0.001);
        expect(cuadro.y + cuadro.alto).toBeLessThanOrEqual(lienzo.alto + 0.001);
        expect(Math.min(cuadro.ancho, cuadro.alto)).toBeGreaterThan(40); // más chica no se distingue qué es
        for (const otro of cuadros.slice(indice + 1)) expect(seTocan(cuadro, otro)).toBe(false);
      });
    }
  });

  it('va de arriba hacia abajo y usa todo el alto', () => {
    const [torso, piernas, pies] = zonasDelLook(['arriba', 'abajo', 'calzado'], { ancho: 100, alto: 212 });
    expect(torso).toEqual({ x: 0, y: 0, ancho: 100, alto: 76 });
    expect(piernas).toEqual({ x: 0, y: 82, ancho: 100, alto: 80 });
    expect(pies).toEqual({ x: 0, y: 168, ancho: 100, alto: 44 });
  });

  it('el abrigo y lo de abajo del abrigo van lado a lado, del mismo tamaño', () => {
    const [abrigo, arriba] = zonasDelLook(['abrigo', 'arriba', 'abajo'], { ancho: 146, alto: 240 });
    expect(arriba).toEqual({ ...abrigo, x: abrigo.ancho + SEPARACION });
    expect(abrigo.ancho).toBe(70);
  });

  it('dos prendas de piernas también, aunque lleguen salteadas', () => {
    const lugares: LugarDeLook[] = ['abajo', 'arriba', 'abajo', 'calzado'];
    const [short, remera, jean, zuecos] = zonasDelLook(lugares, { ancho: 146, alto: 246 });
    expect(jean.y).toBe(short.y);
    expect(jean.x).toBeGreaterThan(short.x);
    expect(remera.y).toBeLessThan(short.y);
    expect(zuecos.y).toBeGreaterThan(short.y);
  });

  it('sin calzado a la vista, el torso y las piernas se reparten su alto', () => {
    const [torso, piernas] = zonasDelLook(['arriba', 'abajo'], { ancho: 145, alto: 246 });
    expect(piernas.y + piernas.alto).toBeCloseTo(246);
    expect(torso.alto).toBeGreaterThan(110);
  });
});
