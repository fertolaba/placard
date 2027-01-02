import { CATEGORY_ZONE, type ZonaDeLook } from '../../../domain/entities/Garment';
import { STYLE_REFERENCES } from '../../../domain/services/styleCatalog';
import { STYLE_ZONES } from '../../outfits/styleVariants';
import type { Cuadro } from '../saved/cuadrosDelCollage';
import { enMayuscula, letraDeLaPieza, lugaresDeLaCarta, trazoDeEtiqueta } from './etiquetasDeLaCarta';
import { medidasDePorEstilo } from './medidasDePorEstilo';

/** Las siete: falta una, faltan dos o falta todo. */
const COMBINACIONES = [1, 2, 3, 4, 5, 6, 7].map((bits) => STYLE_ZONES.filter((_, i) => bits & (1 << i)));
const PANTALLAS = [
  { width: 320, height: 568, tapado: 69 },
  { width: 375, height: 667, tapado: 69 },
  { width: 390, height: 844, tapado: 130 },
  { width: 430, height: 932, tapado: 142 },
];
const CARTAS = PANTALLAS.flatMap(({ tapado, ...ventana }) => [1, 3].map((letra) => medidasDePorEstilo(ventana, tapado, letra).falta));
const sePisan = (a: Cuadro, b: Cuadro) => a.x < b.x + b.ancho && b.x < a.x + a.ancho && a.y < b.y + b.alto && b.y < a.y + a.alto;
const par = (a: Cuadro, b: Cuadro) => [a, b, sePisan(a, b)];

it.each(COMBINACIONES.map((faltan) => [faltan]))('si falta %j, nada se pisa ni se sale, y el hilo no cruza nada', (faltan) => {
  for (const { ancho, altoFotos } of CARTAS) {
    const lugares = lugaresDeLaCarta(ancho, altoFotos, faltan);
    for (const zona of STYLE_ZONES) {
      const { cuadro, hilo } = lugares[zona];
      expect(hilo !== null).toBe(faltan.includes(zona));
      expect(Math.min(cuadro.x, cuadro.y)).toBeGreaterThanOrEqual(0);
      expect(cuadro.x + cuadro.ancho).toBeLessThanOrEqual(ancho);
      expect(cuadro.y + cuadro.alto).toBeLessThanOrEqual(altoFotos);
      expect(Math.min(cuadro.ancho, cuadro.alto)).toBeGreaterThanOrEqual(44);
      for (const otra of STYLE_ZONES.filter((una) => una !== zona)) {
        expect(par(cuadro, lugares[otra].cuadro)).toEqual([cuadro, lugares[otra].cuadro, false]);
        if (!hilo) continue;
        const { desde, hasta } = hilo;
        expect(Math.min(hasta.x, hasta.y)).toBe(0); // llega al borde
        const curva = hasta.x === desde.x ? 5 : 0;
        const porDondePasa = { x: hasta.x, y: hasta.y, ancho: desde.x - hasta.x + curva, alto: desde.y - hasta.y };
        expect(par(porDondePasa, lugares[otra].cuadro)).toEqual([porDondePasa, lugares[otra].cuadro, false]);
      }
    }
  }
});

it('en 390 tienen el tamaño del diseño', () => {
  const { ancho, altoFotos } = medidasDePorEstilo({ width: 390, height: 844 }, 130, 1).falta;
  const lugares = lugaresDeLaCarta(ancho, altoFotos, STYLE_ZONES);
  expect(lugares.torso.cuadro).toMatchObject({ ancho: 152, alto: 156 });
  expect(lugares.piernas.cuadro).toMatchObject({ ancho: 116, alto: 156 });
  expect(lugares.pies.cuadro).toMatchObject({ ancho: 236, alto: 78 });
});

describe('la letra de la pieza', () => {
  const PIEZAS = STYLE_REFERENCES.flatMap(({ slots }) =>
    slots.map(({ label, categories }) => [label, CATEGORY_ZONE[categories[0]] as ZonaDeLook] as const),
  );
  const letraEn = (label: string, zona: ZonaDeLook, { ancho, altoFotos }: { ancho: number; altoFotos: number }, letra = 1) =>
    letraDeLaPieza(enMayuscula(label), lugaresDeLaCarta(ancho, altoFotos, [zona])[zona].cuadro, zona === 'pies', letra);

  it('en 390 es de 20 o casi, salvo "jean, pantalón baggy o pollera", que se achica para entrar en tres renglones', () => {
    const { falta } = medidasDePorEstilo({ width: 390, height: 844 }, 130, 1);
    const letras = new Map(PIEZAS.map(([label, zona]) => [label, letraEn(label, zona, falta)]));
    const largas = [...letras].filter(([, tamano]) => tamano < 18);
    expect(largas.map(([label]) => label)).toEqual(['jean, pantalón baggy o pollera']);
    expect(largas[0][1]).toBeGreaterThanOrEqual(13);
  });

  it.each(PIEZAS)('"%s" se lee también en un iPhone SE', (label, zona) => {
    const { falta } = medidasDePorEstilo({ width: 375, height: 667 }, 69, 1);
    expect(letraEn(label, zona, falta)).toBeGreaterThanOrEqual(12);
  });
});

it('el trazo es la etiqueta más el agujerito', () => {
  for (const acostada of [true, false]) expect(trazoDeEtiqueta(200, 100, acostada).match(/M/g)).toHaveLength(2);
});
