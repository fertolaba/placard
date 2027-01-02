import type { Garment, Subtipo } from '../../../domain/entities/Garment';
import type { Cuadro } from '../saved/cuadrosDelCollage';
import { composicionDeLaCarta, ubicarAccesorios } from './composicionDeLaCarta';
import { medidasDelMazo } from './medidasDelMazo';

const SI_O_NO = [true, false];
const COMBINACIONES = SI_O_NO.flatMap((calzado) =>
  SI_O_NO.flatMap((accesorioArriba) => SI_O_NO.map((accesorioAbajo) => ({ calzado, accesorioArriba, accesorioAbajo }))),
);
const sePisan = (a: Cuadro, b: Cuadro) => a.x < b.x + b.ancho && b.x < a.x + a.ancho && a.y < b.y + b.alto && b.y < a.y + a.alto;

/** Un iPhone SE, uno común y uno grande, con letra normal y con letra grande. */
const ZONAS = [
  { ventana: 375, altoLibre: 412 },
  { ventana: 390, altoLibre: 510 },
  { ventana: 430, altoLibre: 590 },
].flatMap(({ ventana, altoLibre }) => [1, 3].map((letra) => medidasDelMazo(ventana, altoLibre, letra)));

it.each(COMBINACIONES)('nada se pisa ni se sale, y está todo lo que lleva: %j', (lleva) => {
  for (const { ancho, altoFotos } of ZONAS) {
    const composicion = composicionDeLaCarta(ancho, altoFotos, lleva);
    const esperados = ['arriba', 'abajo', ...Object.entries(lleva).flatMap(([lugar, va]) => (va ? [lugar] : []))];
    expect(Object.keys(composicion).sort()).toEqual(esperados.sort());
    const cuadros = Object.values(composicion);
    cuadros.forEach((uno, i) => {
      expect(uno.x).toBeGreaterThanOrEqual(0);
      expect(uno.y).toBeGreaterThanOrEqual(0);
      expect(uno.x + uno.ancho).toBeLessThanOrEqual(ancho);
      expect(uno.y + uno.alto).toBeLessThanOrEqual(altoFotos);
      expect(Math.min(uno.ancho, uno.alto)).toBeGreaterThan(40);
      cuadros.slice(i + 1).forEach((otro) => expect([uno, otro, sePisan(uno, otro)]).toEqual([uno, otro, false]));
    });
  }
});

it('la prenda de arriba es la protagonista, y sin calzado las dos crecen', () => {
  for (const lleva of COMBINACIONES) {
    const { arriba, ...demas } = composicionDeLaCarta(358, 356, lleva);
    for (const otro of Object.values(demas)) expect(arriba.ancho * arriba.alto).toBeGreaterThan(otro.ancho * otro.alto);
    if (lleva.calzado) continue;
    const con = composicionDeLaCarta(358, 356, { ...lleva, calzado: true });
    expect(arriba.alto).toBeGreaterThan(con.arriba.alto);
    // Entre dos accesorios no le queda más lugar.
    if (!(lleva.accesorioArriba && lleva.accesorioAbajo)) expect(demas.abajo.alto).toBeGreaterThan(con.abajo.alto);
  }
});

describe('ubicarAccesorios', () => {
  const de = (subtipo: Subtipo) => ({ id: subtipo, category: 'accesorio', subtipo }) as Garment;
  const ubicados = (...subtipos: Subtipo[]) => {
    const { accesorioArriba, accesorioAbajo } = ubicarAccesorios(subtipos.map(de));
    return [accesorioArriba?.id ?? null, accesorioAbajo?.id ?? null];
  };
  it('cada uno en su lugar', () => {
    expect(ubicados()).toEqual([null, null]);
    expect(ubicados('gorra')).toEqual(['gorra', null]);
    expect(ubicados('medias')).toEqual([null, 'medias']);
    expect(ubicados('lentes', 'bolso')).toEqual(['lentes', 'bolso']);
  });
  it('si los dos son del mismo lugar, el segundo usa el otro', () => {
    expect(ubicados('gorra', 'lentes')).toEqual(['gorra', 'lentes']);
    expect(ubicados('medias', 'bolso')).toEqual(['bolso', 'medias']);
  });
});
