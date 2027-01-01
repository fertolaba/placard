import { esLaMisma, espejar, girar, hayCambios, hayQueDarVuelta, SIN_CAMBIOS, type Orientacion } from './orientacion';

/** Dónde termina un punto de una foto cuadrada de lado 2, con el centro en 0: primero el espejo y después cada giro horario (y va hacia abajo). */
function mover([x, y]: [number, number], { espejada, giros }: Orientacion): [number, number] {
  let punto: [number, number] = [espejada ? -x : x, y];
  for (let i = 0; i < giros; i++) punto = [-punto[1], punto[0]];
  return punto.map((n) => n + 0) as [number, number];
}
const TODAS = [false, true].flatMap((espejada) => ([0, 1, 2, 3] as const).map((giros) => ({ espejada, giros })));

it('espejar da vuelta lo que se ve, y dos veces la deja como estaba', () => {
  for (const antes of TODAS) {
    const [x, y] = mover([1, 0.5], antes);
    expect(mover([1, 0.5], espejar(antes))).toEqual([-x + 0, y]);
    expect(espejar(espejar(antes))).toEqual(antes);
  }
});

it('girar es un cuarto de vuelta horario de lo que se ve, y cuatro la dejan como estaba', () => {
  for (const antes of TODAS) {
    const [x, y] = mover([1, 0.5], antes);
    expect(mover([1, 0.5], girar(antes))).toEqual([-y + 0, x]);
    expect(girar(girar(girar(girar(antes))))).toEqual(antes);
  }
});

it('hayCambios', () => {
  expect(TODAS.filter((una) => !hayCambios(una))).toEqual([SIN_CAMBIOS]);
  expect(esLaMisma(espejar(SIN_CAMBIOS), { espejada: true, giros: 0 })).toBe(true);
});

it('punta a la izquierda: se da vuelta. A la derecha o no se sabe: queda igual', () => {
  expect((['izquierda', 'derecha', null] as const).map(hayQueDarVuelta)).toEqual([true, false, false]);
});
