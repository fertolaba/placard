import { SIN_CAMBIOS, type Orientacion } from '../../../domain/services/orientacion';
import { encajarFoto } from './encajarFoto';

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
