import {
  DRAG_LIFT,
  EXIT_MAX_MS,
  EXIT_MIN_MS,
  EXIT_X,
  REARM_GAP,
  SWIPE_DISTANCE,
  SWIPE_VELOCITY,
  UNCOVERED_AT,
  coverOpacity,
  crossedOutward,
  dragFront,
  dragProgress,
  edgeOpacity,
  exitDuration,
  frontMove,
  indicatorOpacity,
  releaseDirection,
  returnVelocity,
  stackOf,
  thresholdZone,
  type Side,
} from './deckPhysics';

/** Recorre un arrastre cuadro a cuadro como el gesto: devuelve la zona final y cuántas veces vibró. */
function drag(xs: readonly number[]) {
  let zone: Side = 0;
  let buzzes = 0;
  for (const x of xs) {
    const next = thresholdZone(x, zone);
    if (crossedOutward(zone, next)) buzzes += 1;
    zone = next;
  }
  return { zone, buzzes };
}

describe('umbral de decisión', () => {
  it('se cruza en SWIPE_DISTANCE para cada lado', () => {
    expect(thresholdZone(SWIPE_DISTANCE - 1, 0)).toBe(0);
    expect(thresholdZone(SWIPE_DISTANCE, 0)).toBe(1);
    expect(thresholdZone(-SWIPE_DISTANCE, 0)).toBe(-1);
  });

  it('vibra una sola vez al cruzarlo, aunque el dedo siga más allá', () => {
    expect(drag([20, 60, 105, 112, 140, 180, 150]).buzzes).toBe(1);
  });

  it('el dedo que tiembla en el borde no vuelve a vibrar', () => {
    const shaky = [100, 111, 108, 112, SWIPE_DISTANCE - REARM_GAP + 1, 111];
    expect(drag(shaky)).toEqual({ zone: 1, buzzes: 1 });
  });

  it('volver adentro lo rearma: cruzarlo de nuevo vuelve a vibrar', () => {
    expect(drag([120, 60, 120]).buzzes).toBe(2);
    expect(drag([120, 0, -120]).buzzes).toBe(2);
  });

  it('pasar de un lado al otro de golpe también vibra', () => {
    expect(crossedOutward(1, -1)).toBe(true);
    expect(crossedOutward(1, 0)).toBe(false);
  });
});

describe('al soltar', () => {
  it('del otro lado del umbral decide ese lado (lo mismo que se ve y vibra)', () => {
    expect(releaseDirection(0, 1)).toBe(1);
    expect(releaseDirection(0, -1)).toBe(-1);
    expect(releaseDirection(-(SWIPE_VELOCITY - 1), 1)).toBe(1); // volviendo despacio sigue decidido
  });

  it('un tirón rápido de vuelta hacia el centro cancela', () => {
    expect(releaseDirection(-SWIPE_VELOCITY, 1)).toBe(0);
    expect(releaseDirection(SWIPE_VELOCITY + 200, -1)).toBe(0);
  });

  it('adentro del umbral decide solo un tirón rápido, hacia donde va', () => {
    expect(releaseDirection(SWIPE_VELOCITY - 1, 0)).toBe(0);
    expect(releaseDirection(SWIPE_VELOCITY, 0)).toBe(1);
    expect(releaseDirection(-1500, 0)).toBe(-1);
  });

  it('al volver al centro, el resorte hereda la velocidad del dedo solo si iba hacia el centro', () => {
    expect(returnVelocity(60, -300)).toBe(-300);
    expect(returnVelocity(-60, 300)).toBe(300);
    expect(returnVelocity(60, 300)).toBe(0);
    expect(returnVelocity(0, 300)).toBe(0);
  });
});

describe('duración de la salida', () => {
  it('sigue la velocidad del dedo: Easing.out(quad) arranca a 2 × distancia / duración', () => {
    const from = 150;
    const velocity = 3000;
    const ms = exitDuration(from, 1, velocity);
    const startSpeed = (2 * (EXIT_X - from)) / (ms / 1000);
    expect(Math.abs(startSpeed - velocity)).toBeLessThan(velocity * 0.01);
  });

  it('más rápido el dedo, más corta la salida, entre los topes', () => {
    expect(exitDuration(120, 1, 4000)).toBeLessThan(exitDuration(120, 1, 3000));
    expect(exitDuration(120, 1, 3000)).toBeLessThan(EXIT_MAX_MS);
    expect(exitDuration(0, 1, 100000)).toBe(EXIT_MIN_MS);
    expect(exitDuration(120, 1, 50)).toBe(EXIT_MAX_MS);
  });

  it('los botones (sin velocidad) y la velocidad en contra usan el máximo', () => {
    expect(exitDuration(0, 1, 0)).toBe(EXIT_MAX_MS);
    expect(exitDuration(0, -1, 0)).toBe(EXIT_MAX_MS);
    expect(exitDuration(130, 1, -400)).toBe(EXIT_MAX_MS);
  });

  it('es simétrica para los dos lados', () => {
    expect(exitDuration(-140, -1, -2600)).toBe(exitDuration(140, 1, 2600));
  });
});

describe('indicación y carta de atrás', () => {
  it('la opacidad crece con la distancia y se llena en el umbral, solo de su lado', () => {
    expect(indicatorOpacity(0, 1)).toBe(0);
    expect(indicatorOpacity(SWIPE_DISTANCE / 2, 1)).toBeCloseTo(0.5);
    expect(indicatorOpacity(SWIPE_DISTANCE * 2, 1)).toBe(1);
    expect(indicatorOpacity(SWIPE_DISTANCE, -1)).toBe(0);
    expect(indicatorOpacity(-SWIPE_DISTANCE, -1)).toBe(1);
  });

  it('el progreso del arrastre está acotado', () => {
    expect(dragProgress(-SWIPE_DISTANCE / 4)).toBeCloseTo(0.25);
    expect(dragProgress(SWIPE_DISTANCE * 3)).toBe(1);
  });

  it('la carta de atrás se acerca mientras se arrastra, hasta DRAG_LIFT en el umbral', () => {
    const top = 4;
    expect(stackOf(top + 1, dragFront(top, 0))).toBe(1);
    expect(stackOf(top + 1, dragFront(top, SWIPE_DISTANCE))).toBeCloseTo(1 - DRAG_LIFT);
    expect(stackOf(top + 1, dragFront(top, -SWIPE_DISTANCE * 2))).toBeCloseTo(1 - DRAG_LIFT);
  });

  it('la de arriba no se mueve con el frente', () => {
    expect(stackOf(4, dragFront(4, SWIPE_DISTANCE))).toBe(0);
    expect(stackOf(4, 5)).toBe(0); // ya decidida: el frente pasó al siguiente
  });

  it('la de atrás espera tapada, y antes del umbral ya se ve la idea', () => {
    expect(coverOpacity(1)).toBe(1);
    expect(coverOpacity(UNCOVERED_AT)).toBe(0);
    expect(coverOpacity(stackOf(5, dragFront(4, SWIPE_DISTANCE / 2)))).toBe(0);
    expect(coverOpacity(0)).toBe(0);
  });

  it('hay un borde por cada idea que queda, hasta dos, y el que sobra se va mientras sube la siguiente', () => {
    const bordes = (total: number, front: number) => [1, 2].map((place) => edgeOpacity(place, total, front));
    expect(bordes(30, 0)).toEqual([1, 1]);
    expect(bordes(3, 0)).toEqual([1, 1]);
    expect(bordes(3, 0.5)).toEqual([1, 0.5]);
    expect(bordes(3, 1)).toEqual([1, 0]);
    expect(bordes(3, 2)).toEqual([0, 0]);
  });
});

describe('frente del mazo al cambiar el índice', () => {
  it('no reinicia la animación que lanzó la carta al decidir', () => {
    expect(frontMove(5, 5, true, false)).toBe('keep');
  });

  it('avanzar o Deshacer una carta se anima', () => {
    expect(frontMove(5, 6, true, false)).toBe('animate');
    expect(frontMove(5, 4, true, false)).toBe('animate');
  });

  it('volver a empezar, un mazo nuevo o movimiento reducido van sin animación', () => {
    expect(frontMove(30, 0, true, false)).toBe('snap');
    expect(frontMove(1, 0, false, false)).toBe('snap');
    expect(frontMove(0, 0, false, false)).toBe('snap');
    expect(frontMove(5, 4, true, true)).toBe('snap');
  });
});
