import { SIN_CAMBIOS, type Orientacion } from '../../../domain/services/orientacion';
import { encajarFoto, encajarPrenda } from './encajarFoto';

const [ANCHO, ALTO] = [335, 220];
const girada = (giros: Orientacion['giros'], espejada = false): Orientacion => ({ espejada, giros });

/** Lo que mide en la pantalla la foto dibujada con "contain" en el cuadro, después de girarla y de cambiarle el tamaño. */
function dibujada(proporcion: number, orientacion: Orientacion) {
  const { transform } = encajarFoto(ANCHO, ALTO, proporcion, orientacion);
  const scale = (transform[0] as { scale: number }).scale;
  const ancho = Math.min(ANCHO, ALTO * proporcion);
  const lados = [ancho * scale, (ancho / proporcion) * scale];
  return orientacion.giros % 2 === 1 ? lados.reverse() : lados;
}

it('entra entera, sin estirarse y lo más grande que se puede, en cualquier orientación', () => {
  for (const proporcion of [0.5, 0.75, 1, 1.5, 3]) {
    for (const giros of [0, 1, 2, 3] as const) {
      const { width, height } = encajarFoto(ANCHO, ALTO, proporcion, girada(giros, true));
      const [ancho, alto] = dibujada(proporcion, girada(giros, true));
      expect(ancho).toBeCloseTo(width);
      expect(alto).toBeCloseTo(height);
      expect(ancho / alto).toBeCloseTo(giros % 2 === 1 ? 1 / proporcion : proporcion);
      expect(Math.max(ancho / ANCHO, alto / ALTO)).toBeCloseTo(1); // toca dos bordes del cuadro y no pasa ninguno
    }
  }
});

it('primero espeja y después gira en horario, y una cuadrada no cambia de tamaño', () => {
  expect(encajarFoto(ANCHO, ALTO, 1, girada(1, true)).transform).toEqual([{ scale: 1 }, { rotate: '90deg' }, { scaleX: -1 }]);
  expect(encajarFoto(ANCHO, ALTO, 1.5, SIN_CAMBIOS).transform).toEqual([{ scale: 1 }, { rotate: '0deg' }, { scaleX: 1 }]);
});

it('hasta saber la proporción ocupa todo el cuadro', () => {
  expect(encajarFoto(ANCHO, ALTO, undefined, girada(3))).toMatchObject({ width: ANCHO, height: ALTO, transform: [{ scale: 1 }, {}, {}] });
});

describe('encajarPrenda', () => {
  const MARGEN = 0.03;
  /** Dónde queda en el cuadro un punto de la foto (en partes de 0 a 1), siguiendo lo que hace React Native con la imagen. */
  function enElCuadro([x, y]: [number, number], proporcion: number, orientacion: Orientacion, medida: Parameters<typeof encajarPrenda>[4]) {
    const { translateX, translateY, scale } = encajarPrenda(ANCHO, ALTO, proporcion, orientacion, medida);
    const ancho = Math.min(ANCHO, ALTO * proporcion);
    let [px, py] = [(x - 0.5) * ancho, (y - 0.5) * (ancho / proporcion)];
    if (orientacion.espejada) px = -px;
    for (let i = 0; i < orientacion.giros; i++) [px, py] = [-py, px];
    return [ANCHO / 2 + translateX + px * scale, ALTO / 2 + translateY + py * scale];
  }

  it('la prenda entra entera, centrada y lo más grande que se puede, también espejada o girada', () => {
    for (const medida of [
      { x: 0.3, y: 0.2, ancho: 0.4, alto: 0.5 }, // centrada
      { x: 0, y: 0.5, ancho: 0.6, alto: 0.5 }, // pegada a una esquina
    ]) {
      const [x, hastaX] = [Math.max(0, medida.x - MARGEN), Math.min(1, medida.x + medida.ancho + MARGEN)];
      const [y, hastaY] = [Math.max(0, medida.y - MARGEN), Math.min(1, medida.y + medida.alto + MARGEN)];
      for (const proporcion of [0.75, 1, 1.5]) {
        for (const giros of [0, 1, 2, 3] as const) {
          for (const espejada of [false, true]) {
            const puntas = ([[x, y], [hastaX, hastaY]] as [number, number][]).map((punta) => enElCuadro(punta, proporcion, { giros, espejada }, medida));
            const [izquierda, derecha] = puntas.map(([px]) => px).sort((a, b) => a - b);
            const [arriba, abajo] = puntas.map(([, py]) => py).sort((a, b) => a - b);
            expect(izquierda + derecha).toBeCloseTo(ANCHO);
            expect(arriba + abajo).toBeCloseTo(ALTO);
            expect(Math.max((derecha - izquierda) / ANCHO, (abajo - arriba) / ALTO)).toBeCloseTo(1);
          }
        }
      }
    }
  });

  it('recortar siempre agranda', () => {
    expect(encajarPrenda(ANCHO, ALTO, 1, SIN_CAMBIOS, { x: 0.25, y: 0.25, ancho: 0.5, alto: 0.5 }).scale).toBeCloseTo(1 / 0.56);
  });
});
