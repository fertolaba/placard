import { altoDeLaGrilla, armarGrilla, cuantosCargar, MAX_VACIOS, pisoDe, proporcionDe, proporcionesVacias, seDibuja, tramoDe } from './grillaDeFotos';

const SEPARACION = 12;
const ANCHOS = [161, 169, 189, 214]; // iPhone de 375, 390 y 430, y el tope de 480
const VERTICAL = proporcionDe({ ancho: 1000, alto: 1500 });
const CUADRADA = proporcionDe({ ancho: 800, alto: 800 });
const HORIZONTAL = proporcionDe({ ancho: 1200, alto: 900 });

/** Siempre las mismas, para que un error se pueda repetir. */
function azar(semilla: number): () => number {
  let estado = semilla;
  return () => {
    estado = (estado * 16807) % 2147483647;
    return estado / 2147483647;
  };
}
const muchas = (cuantas: number, semilla: number): number[] => {
  const siguiente = azar(semilla);
  return Array.from({ length: cuantas }, () => proporcionDe({ ancho: 0.3 + siguiente() * 1.5, alto: 1 }));
};
const COMBINACIONES = Array.from({ length: 200 }, (_, i) => muchas(1 + (i % 80), i + 1));

describe('la proporción', () => {
  it('es la de la foto, sea vertical, cuadrada u horizontal', () => {
    expect(VERTICAL).toBeCloseTo(2 / 3);
    expect(CUADRADA).toBe(1);
    expect(HORIZONTAL).toBeCloseTo(4 / 3);
  });

  it('se limita a 1:2 y a 4:3', () => {
    expect(proporcionDe({ ancho: 500, alto: 1000 })).toBe(0.5);
    expect(proporcionDe({ ancho: 499, alto: 1000 })).toBe(0.5);
    expect(proporcionDe({ ancho: 501, alto: 1000 })).toBe(0.501);
    expect(proporcionDe({ ancho: 1600, alto: 900 })).toBe(4 / 3);
    expect(proporcionDe({ ancho: 1330, alto: 1000 })).toBe(1.33);
  });

  it('unas medidas que no sirven no rompen la grilla', () => {
    for (const [ancho, alto] of [[0, 0], [0, 900], [-5, 900], [NaN, 900], [900, NaN]]) expect(proporcionDe({ ancho, alto })).toBe(1);
    expect(proporcionDe({ ancho: 900, alto: 0 })).toBe(4 / 3);
  });
});

describe('dónde va cada foto', () => {
  it('cada tarjeta mide lo que le da su foto', () => {
    const [vertical, cuadrada, horizontal] = armarGrilla([VERTICAL, CUADRADA, HORIZONTAL], 180, SEPARACION);
    expect(vertical).toEqual({ izquierda: 0, arriba: 0, alto: 270 });
    expect(cuadrada).toEqual({ izquierda: 192, arriba: 0, alto: 180 });
    expect(horizontal).toEqual({ izquierda: 192, arriba: 192, alto: 135 }); // en la más corta
  });

  it('si las dos columnas están iguales, a la izquierda', () => {
    expect(armarGrilla([1, 1, 1, 1], 100, SEPARACION).map(({ izquierda }) => izquierda)).toEqual([0, 112, 0, 112]);
  });

  it('no se deforma ninguna ni se tocan entre sí, en cualquier iPhone', () => {
    for (const ancho of ANCHOS) {
      for (const proporciones of COMBINACIONES) {
        const terminan = new Map<number, number>();
        armarGrilla(proporciones, ancho, SEPARACION).forEach(({ izquierda, arriba, alto }, i) => {
          expect(Math.abs(ancho / proporciones[i] - alto)).toBeLessThanOrEqual(0.5);
          expect([0, ancho + SEPARACION]).toContain(izquierda);
          expect(arriba).toBe(terminan.has(izquierda) ? (terminan.get(izquierda) ?? 0) + SEPARACION : 0);
          terminan.set(izquierda, arriba + alto);
        });
      }
    }
  });

  it('sumar al final no mueve a ninguna de las que estaban', () => {
    for (const proporciones of COMBINACIONES) {
      const antes = armarGrilla(proporciones, 161, SEPARACION);
      const despues = armarGrilla([...proporciones, ...muchas(20, 7)], 161, SEPARACION);
      expect(despues.slice(0, antes.length)).toEqual(antes);
    }
  });

  it('ninguna empieza más arriba que la anterior, y a la misma altura va primero la de la izquierda: es el orden de VoiceOver', () => {
    for (const proporciones of COMBINACIONES) {
      const lugares = armarGrilla(proporciones, 161, SEPARACION);
      const porPosicion = [...lugares].sort((a, b) => a.arriba - b.arriba || a.izquierda - b.izquierda);
      expect(porPosicion).toEqual(lugares);
    }
  });

  it('las dos columnas terminan parejas: como mucho, una foto de diferencia', () => {
    for (const proporciones of COMBINACIONES) {
      const lugares = armarGrilla(proporciones, 161, SEPARACION);
      const [izquierda, derecha] = [0, 1].map((cual) => altoDeLaGrilla(lugares.filter((lugar) => lugar.izquierda > 0 === (cual === 1))));
      expect(Math.abs(izquierda - derecha)).toBeLessThanOrEqual(Math.max(...lugares.map(({ alto }) => alto)) + SEPARACION);
    }
  });

  it('el alto es el de la columna más larga, y sin fotos es 0', () => {
    expect(altoDeLaGrilla(armarGrilla([1, 0.5, 1], 100, SEPARACION))).toBe(212);
    expect(altoDeLaGrilla([])).toBe(0);
  });
});

describe('los lugares vacíos', () => {
  it('son distintos entre sí, y cada lugar de la lista tiene siempre el mismo', () => {
    const todos = proporcionesVacias(0, MAX_VACIOS);
    expect(new Set(todos).size).toBe(MAX_VACIOS);
    expect(proporcionesVacias(2, 3)).toEqual(todos.slice(2, 5));
    expect(proporcionesVacias(MAX_VACIOS + 1, 2)).toEqual(todos.slice(1, 3));
    expect(proporcionesVacias(5, 0)).toEqual([]);
  });
});

describe('según por dónde va el scroll', () => {
  const PANTALLA = 800;
  const lugares = armarGrilla(muchas(80, 3), 161, SEPARACION);
  const dibujadas = (y: number) => lugares.filter((lugar) => seDibuja(lugar, tramoDe(y, PANTALLA), PANTALLA));

  it('va de a media pantalla, y al rebotar arriba de todo no es negativo', () => {
    expect([-60, 0, 399, 400, 1250].map((y) => tramoDe(y, PANTALLA))).toEqual([0, 0, 0, 400, 1200]);
  });

  it('se dibujan todas las que se ven, con una pantalla de más para cada lado, y no las 80', () => {
    for (let y = 0; y < altoDeLaGrilla(lugares) - PANTALLA; y += 37) {
      const cerca = lugares.filter(({ arriba, alto }) => arriba + alto >= y - PANTALLA && arriba <= y + PANTALLA * 2);
      expect(dibujadas(y)).toEqual(expect.arrayContaining(cerca));
      expect(dibujadas(y).length).toBeLessThan(40);
    }
  });

  it('el contenido nunca puede terminar antes de lo que se ve, ni se lo hace más largo de lo que era', () => {
    for (let fondo = 0; fondo <= 3000; fondo += 37) {
      expect(pisoDe(fondo, 3000, PANTALLA)).toBeGreaterThanOrEqual(fondo);
      expect(pisoDe(fondo, 3000, PANTALLA)).toBeLessThanOrEqual(3000);
    }
    expect(pisoDe(3060, 3000, PANTALLA)).toBe(3000); // al rebotar abajo de todo
    expect(pisoDe(900, 3000, PANTALLA)).toBe(1200); // lejos del final no estorba
  });

  it('se cargan hasta unas dos pantallas más abajo, siempre las primeras de la lista', () => {
    const cuantos = cuantosCargar(lugares, 0, PANTALLA);
    expect(cuantos).toBeLessThan(40);
    expect(lugares[cuantos - 1].arriba).toBeLessThanOrEqual(PANTALLA * 3);
    expect(lugares[cuantos].arriba).toBeGreaterThan(PANTALLA * 3);
    expect(cuantosCargar(lugares, 1200, PANTALLA)).toBeGreaterThan(cuantos);
  });
});
