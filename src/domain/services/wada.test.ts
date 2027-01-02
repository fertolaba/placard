import type { Garment, GarmentCategory } from '../entities/Garment';
import { garment as deLaLista } from '../testing/catorcePrendas';
import { ciede2000 } from './ciede2000';
import { hexToRgb, rgbToLab } from './colorDetection';
import { coincidenciaWada, WADA_DE_DOS, WADA_DE_TRES } from './wada';
import { WADA_COLORES } from './wadaColores';

// La fórmula de verdad, contando cuántas veces se usa.
jest.mock('./ciede2000', () => ({ ciede2000: jest.fn(jest.requireActual('./ciede2000').ciede2000) }));

const distancia = (uno: string, otro: string) => ciede2000(rgbToLab(...hexToRgb(uno)), rgbToLab(...hexToRgb(otro)));
const prenda = (category: GarmentCategory, colorHex: string, extra: Partial<Garment> = {}): Garment => ({
  ...deLaLista(category, { arriba: 'Remera', top: 'Top', abajo: 'Pantalón', pollera: 'Pollera', calzado: 'Zapatillas', accesorio: 'Gorra' }[category], category, ['Negro']),
  colorHex,
  ...extra,
});
const look = (arriba: string, abajo: string, calzado: string) => [prenda('arriba', arriba), prenda('abajo', abajo), prenda('calzado', calzado)];
/** Con los colores de la lista de la app. */
const conNombres = (arriba: string, abajo: string, calzado: string, nombreDelAbajo = 'Pantalón') => [
  deLaLista('a', 'Remera', 'arriba', [arriba]),
  deLaLista('b', nombreDelAbajo, 'abajo', [abajo]),
  deLaLista('c', 'Zapatillas', 'calzado', [calzado]),
];

const combinaciones = new Map<number, string[]>();
for (const [hex, numeros] of WADA_COLORES) for (const numero of numeros) combinaciones.set(numero, [...(combinaciones.get(numero) ?? []), hex]);

describe('los datos del diccionario', () => {
  it('son 159 colores distintos y las combinaciones 1 a 348: 120 de 2, 120 de 3 y 108 de 4', () => {
    expect(new Set(WADA_COLORES.map(([hex]) => hex)).size).toBe(159);
    for (const [hex] of WADA_COLORES) expect(hex).toMatch(/^#[0-9A-F]{6}$/);
    expect([...combinaciones.keys()].sort((a, b) => a - b)).toEqual(Array.from({ length: 348 }, (_, i) => i + 1));
    const de = (cuantos: number) => [...combinaciones.values()].filter((colores) => colores.length === cuantos).length;
    expect([de(2), de(3), de(4)]).toEqual([120, 120, 108]);
  });
});

describe('de a tres', () => {
  const [UNO, DOS, TRES] = combinaciones.get(123)!; // #F58E84, #F8ED43, #7A4456

  it('una combinación con sus hex exactos coincide', () => {
    const prendas = look(UNO, DOS, TRES);
    expect(coincidenciaWada(prendas)).toEqual({ numero: 123, colores: [UNO, DOS, TRES], prendas, puntos: 3 });
    for (const [a, b, c] of combinaciones.values()) {
      if (!c) continue;
      // Hay tres colores que están juntos en dos combinaciones: sale la primera.
      const [primera] = [...combinaciones].filter(([, colores]) => [a, b, c].every((hex) => colores.includes(hex))).map(([numero]) => numero).sort((x, y) => x - y);
      expect(coincidenciaWada(look(a, b, c))?.numero).toBe(primera);
    }
  });

  it('un color apenas distinto también, y uno lejano no', () => {
    expect(coincidenciaWada(look('#F08A88', DOS, TRES))?.numero).toBe(123);
    expect(coincidenciaWada(look('#3E7B4F', DOS, TRES))?.numero).not.toBe(123);
    expect(coincidenciaWada(look('#00FF00', DOS, TRES))).toBeNull();
  });

  it('el límite es 12', () => {
    const [cerca, lejos] = ['#BB8E84', '#BA8E84'];
    expect(distancia(cerca, UNO)).toBeLessThanOrEqual(WADA_DE_TRES.distancia);
    expect(distancia(lejos, UNO)).toBeGreaterThan(WADA_DE_TRES.distancia);
    expect(distancia(lejos, UNO)).toBeLessThan(12.2);
    expect(coincidenciaWada(look(cerca, DOS, TRES))?.numero).toBe(123);
    expect(coincidenciaWada(look(lejos, DOS, TRES))).toBeNull();
  });

  it('de una combinación de cuatro, la muestra entera: negro + rosa + verde', () => {
    const coincidencia = coincidenciaWada(conNombres('Negro', 'Rosa', 'Verde'))!;
    expect(coincidencia).toMatchObject({ numero: 242, puntos: 3 });
    expect(coincidencia.colores).toEqual(combinaciones.get(242));
    expect(coincidencia.colores).toHaveLength(4);
  });

  it('dos prendas no usan el mismo color de Wada', () => {
    expect(coincidenciaWada(look(UNO, DOS, UNO))).toBeNull();
    expect(coincidenciaWada(look(UNO, UNO, TRES))).toBeNull();
  });

  it('dos prendas iguales van con dos colores parecidos de la combinación, aunque a las dos les quede más cerca el mismo', () => {
    const [claro, menta, oscuro] = combinaciones.get(202)!;
    expect(distancia(menta, claro)).toBeLessThan(WADA_DE_TRES.distancia);
    expect(coincidenciaWada(look(menta, oscuro, menta))).toMatchObject({ numero: 202, puntos: 3 });
  });

  it('dos o tres prendas neutras coinciden solo así', () => {
    expect(coincidenciaWada(conNombres('Negro', 'Gris claro', 'Rojo'))).toMatchObject({ numero: 221, puntos: 3 });
    expect(coincidenciaWada(conNombres('Crudo', 'Marrón', 'Camel'))).toMatchObject({ numero: 296, puntos: 3 });
    expect(coincidenciaWada(conNombres('Negro', 'Negro', 'Rojo'))).toBeNull();
    expect(coincidenciaWada(conNombres('Negro', 'Negro', 'Blanco'))).toBeNull();
  });
});

describe('de a dos, con una neutra', () => {
  it('remera roja + pantalón gris + zapatillas rosas: coinciden la remera y las zapatillas', () => {
    const [remera, pantalon, zapatillas] = conNombres('Rojo', 'Gris', 'Rosa');
    const esperada = { numero: 97, colores: combinaciones.get(97), prendas: [remera, zapatillas], puntos: 2 };
    expect(coincidenciaWada([remera, pantalon, zapatillas])).toEqual(esperada);
    expect(combinaciones.get(97)).toHaveLength(2);
  });

  it('la neutra puede ser cualquiera de las tres', () => {
    for (const [a, b, c] of [['Gris', 'Rojo', 'Rosa'], ['Rojo', 'Gris', 'Rosa'], ['Rojo', 'Rosa', 'Gris']]) {
      const prendas = conNombres(a, b, c);
      expect(coincidenciaWada(prendas)).toMatchObject({ numero: 97, prendas: prendas.filter(({ colorName }) => colorName !== 'Gris') });
    }
  });

  it('un celeste es neutro solo si es un jean', () => {
    expect(coincidenciaWada(conNombres('Rojo', 'Celeste', 'Rosa'))).toBeNull(); // ninguna neutra
    expect(coincidenciaWada(conNombres('Rojo', 'Celeste', 'Rosa', 'Jean'))).toMatchObject({ numero: 97, puntos: 2 });
  });

  it('el límite es 8', () => {
    const [naranja, azul] = combinaciones.get(1)!;
    const [cerca, lejos] = ['#B66629', '#B56629'];
    expect(distancia(cerca, naranja)).toBeLessThanOrEqual(WADA_DE_DOS.distancia);
    expect(distancia(lejos, naranja)).toBeGreaterThan(WADA_DE_DOS.distancia);
    expect(distancia(lejos, naranja)).toBeLessThan(8.2);
    expect(coincidenciaWada(look(cerca, '#FFFFFF', azul))).toMatchObject({ numero: 1, puntos: 2 });
    expect(coincidenciaWada(look(lejos, '#FFFFFF', azul))).toBeNull();
  });
});

describe('cuál gana', () => {
  it('la de a tres, aunque también haya una de a dos', () => {
    expect(coincidenciaWada(conNombres('Rojo', 'Gris', 'Rosa'))).toMatchObject({ numero: 97, puntos: 2 });
    expect(coincidenciaWada(conNombres('Rojo', 'Crudo', 'Rosa'))).toMatchObject({ numero: 246, puntos: 3 });
  });

  it('el empate da siempre lo mismo: la de número más bajo, en cualquier orden', () => {
    const iguales = combinaciones.get(135)!.filter((hex) => combinaciones.get(294)!.includes(hex));
    expect(iguales).toHaveLength(3);
    for (const [a, b, c] of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
      expect(coincidenciaWada(look(iguales[a], iguales[b], iguales[c]))?.numero).toBe(135);
    }
  });

  it('no depende del orden en que llegan las prendas', () => {
    for (const [arriba, abajo, calzado] of [['Rojo', 'Gris', 'Rosa'], ['Azul marino', 'Camel', 'Celeste'], ['Verde', 'Beige', 'Mostaza']]) {
      const [a, b, c] = conNombres(arriba, abajo, calzado);
      const esperada = coincidenciaWada([a, b, c]);
      expect(esperada).not.toBeNull();
      for (const orden of [[a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a]]) expect(coincidenciaWada(orden)).toEqual(esperada);
    }
  });
});

describe('qué mira', () => {
  const roja = conNombres('Rojo', 'Gris', 'Rosa');

  it('sin las tres prendas no hay coincidencia', () => {
    for (const falta of roja) expect(coincidenciaWada(roja.filter((item) => item !== falta))).toBeNull();
    expect(coincidenciaWada([])).toBeNull();
  });

  it('ni los detalles ni los accesorios cuentan', () => {
    const gorra = prenda('accesorio', '#3E7B4F');
    const sin = coincidenciaWada(roja);
    expect(coincidenciaWada([gorra, ...roja])).toEqual(sin);
    expect(coincidenciaWada([gorra, ...roja.slice(0, 2)])).toBeNull(); // no reemplaza al calzado
    const conDetalles = roja.map((item) => ({ ...item, secondaryColors: [{ name: 'Verde', hex: '#3E7B4F', zona: 'grande' as const }] }));
    expect(coincidenciaWada(conDetalles)).toMatchObject({ numero: 97, puntos: 2 });
    // El rosa como detalle no alcanza.
    const rosaDeDetalle = { ...roja[2], colorHex: '#26262B', secondaryColors: [{ name: 'Rosa', hex: '#E3A1B5' }] };
    expect(coincidenciaWada([roja[0], roja[1], rosaDeDetalle])).toBeNull();
  });

  it('con dos capas arriba cuenta la primera, como en Guardados; un top y una pollera valen igual', () => {
    expect(coincidenciaWada([...roja, prenda('arriba', '#00FF00')])).toEqual(coincidenciaWada(roja));
    const [top, pollera] = [prenda('top', '#C0392B'), prenda('pollera', '#8E8E93')];
    expect(coincidenciaWada([top, pollera, roja[2]])).toMatchObject({ numero: 97, prendas: [top, roja[2]] });
  });

  it('un hex en minúsculas es el mismo, y uno inválido no coincide ni rompe', () => {
    expect(coincidenciaWada(look('#f58e84', '#f8ed43', '#7a4456'))?.numero).toBe(123);
    for (const invalido of ['', '#', '#FFF', 'rojo', '#GG0000']) {
      expect(coincidenciaWada(look(invalido, '#F8ED43', '#7A4456'))).toBeNull();
      expect(coincidenciaWada(look('#C0392B', invalido, '#E3A1B5'))).toBeNull();
    }
  });

  it('los colores cercanos de cada hex se calculan una sola vez', () => {
    const cuenta = jest.mocked(ciede2000);
    cuenta.mockClear();
    const nuevos = look('#F58E81', '#F8ED41', '#7A4451');
    expect(coincidenciaWada(nuevos)?.numero).toBe(123);
    expect(cuenta).toHaveBeenCalledTimes(3 * WADA_COLORES.length);
    cuenta.mockClear();
    coincidenciaWada(nuevos);
    coincidenciaWada(look('#7a4451', '#f58e81', '#f8ed41')); // los mismos, en otras prendas y en minúsculas
    expect(cuenta).not.toHaveBeenCalled();
  });
});
