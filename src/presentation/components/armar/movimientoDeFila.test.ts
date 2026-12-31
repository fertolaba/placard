import { CADA_CUANTO_MS, crearMovimientoDeFila, TRAMO_FINAL } from './movimientoDeFila';

const PASO = 100;

/** Una lista de mentira: `mover` sin animar llega enseguida; animado, cuando la prueba dice. */
function armarFila(cantidad = 200, animada = true) {
  let x = 0;
  const movimientos: { x: number; animado: boolean }[] = [];
  const confirmar = jest.fn();
  const fila = crearMovimientoDeFila({
    donde: () => x,
    mover: (hasta, animado) => {
      movimientos.push({ x: hasta, animado });
      if (!animado) x = hasta;
    },
    confirmar,
  });
  fila.ajustar({ paso: PASO, cantidad, animada });
  return {
    fila,
    movimientos,
    confirmar,
    irA: (hasta: number) => {
      x = hasta;
    },
    donde: () => x,
  };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
const pasaElTiempo = () => jest.advanceTimersByTime(CADA_CUANTO_MS * 4);

describe('con el dedo', () => {
  it('confirma al frenar, no mientras se desliza', () => {
    const { fila, irA, confirmar } = armarFila();
    fila.empezo();
    irA(180);
    fila.solto();
    expect(confirmar).not.toHaveBeenCalled();
    irA(300);
    fila.freno(300);
    pasaElTiempo();
    expect(confirmar.mock.calls).toEqual([[3]]);
  });

  it('si se suelta sin impulso justo en una prenda, también confirma', () => {
    const { fila, irA, confirmar } = armarFila();
    fila.empezo();
    irA(200);
    fila.solto(); // sin aviso de freno
    pasaElTiempo();
    expect(confirmar.mock.calls).toEqual([[2]]);
  });

  it('si lo frenan entre dos prendas, va a la más cercana', () => {
    const { fila, irA, confirmar, movimientos } = armarFila();
    fila.empezo();
    irA(240);
    fila.freno(240);
    expect(movimientos).toEqual([{ x: 200, animado: true }]);
    irA(200);
    fila.freno(200);
    expect(confirmar.mock.calls).toEqual([[2]]);
  });
});

describe('tocar una vecina', () => {
  it('la trae al medio y confirma al llegar', () => {
    const { fila, irA, confirmar, movimientos } = armarFila();
    fila.tocar(1);
    expect(movimientos).toEqual([{ x: 100, animado: true }]);
    expect(confirmar).not.toHaveBeenCalled();
    irA(100);
    fila.freno(100);
    expect(confirmar.mock.calls).toEqual([[1]]);
  });

  it('tocar la del medio no hace nada', () => {
    const { fila, movimientos } = armarFila();
    fila.tocar(0);
    expect(movimientos).toEqual([]);
  });
});

describe('cuando la mueve la app', () => {
  it('no confirma: ya está elegida', () => {
    const { fila, irA, confirmar } = armarFila();
    fila.llevar(1);
    irA(100);
    fila.freno(100);
    pasaElTiempo();
    expect(confirmar).not.toHaveBeenCalled();
  });

  it('un salto largo se acerca sin animar y anima solo el final', () => {
    const { fila, movimientos } = armarFila();
    fila.llevar(150);
    expect(movimientos).toEqual([
      { x: (150 - TRAMO_FINAL) * PASO, animado: false },
      { x: 150 * PASO, animado: true },
    ]);
  });

  it('con "reducir movimiento", o si cambió el placard, va directo', () => {
    const quieta = armarFila(200, false);
    quieta.fila.llevar(150);
    expect(quieta.movimientos).toEqual([{ x: 150 * PASO, animado: false }]);
    const { fila, movimientos } = armarFila();
    fila.llevar(3, true);
    expect(movimientos).toEqual([{ x: 300, animado: false }]);
  });

  it('"Mezclar" a mitad de un deslizamiento: el freno de ese deslizamiento ya no cuenta', () => {
    const { fila, irA, confirmar, donde } = armarFila();
    fila.empezo();
    irA(350);
    fila.solto();
    fila.llevar(8);
    fila.freno(400); // llega tarde
    pasaElTiempo();
    expect(confirmar).not.toHaveBeenCalled();
    expect(donde()).toBe(800);
  });

  it('"Mezclar" que deja la misma prenda también frena la fila que venía deslizándose', () => {
    const { fila, irA, confirmar, donde } = armarFila();
    fila.empezo();
    irA(350);
    fila.solto();
    fila.llevar(0);
    pasaElTiempo();
    expect(confirmar).not.toHaveBeenCalled();
    expect(donde()).toBe(0);
  });

  it('si la agarra el dedo en el camino, manda el dedo', () => {
    const { fila, irA, confirmar } = armarFila();
    fila.llevar(8);
    irA(650);
    fila.empezo();
    irA(500);
    fila.freno(500);
    expect(confirmar.mock.calls).toEqual([[5]]);
  });
});

it('el candado la frena en la que se ve y dice cuál es', () => {
  const { fila, irA, donde } = armarFila();
  expect(fila.parar()).toBeNull();
  fila.empezo();
  irA(260);
  fila.solto();
  expect(fila.parar()).toBe(3);
  expect(donde()).toBe(300);
});

it('en la web, donde nada avisa que frenó, confirma cuando se queda quieta', () => {
  const { fila, irA, confirmar } = armarFila();
  irA(130);
  fila.rodo();
  irA(200);
  fila.rodo();
  pasaElTiempo();
  expect(confirmar.mock.calls).toEqual([[2]]);
});

it('pasarse de la punta cuenta como la última', () => {
  const { fila, irA, confirmar } = armarFila(3);
  fila.empezo();
  irA(260);
  fila.freno(260);
  irA(200);
  fila.freno(200);
  expect(confirmar.mock.calls).toEqual([[2]]);
});
