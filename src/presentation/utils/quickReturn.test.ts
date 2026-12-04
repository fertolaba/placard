import {
  BAR_BOTTOM_PAD,
  REVEAL_AFTER,
  barIsShown,
  barOffset,
  gridStartOffset,
  headerOffset,
  isProgrammaticScroll,
  quickReturnStep,
  snapTarget,
  statusBackdropOpacity,
  type QuickReturnState,
} from './quickReturn';

const BAR = 140; // alto de la barra compacta, con el área segura
const HEADER = 330;
const HIDDEN: QuickReturnState = { hide: 1, upTravel: 0, revealing: false, dissolving: false };
const SHOWN: QuickReturnState = { hide: 0, upTravel: 0, revealing: true, dissolving: false };
// En el medio de la lista: el encabezado completo quedó muy arriba.
const mid = (dy: number) => ({ y: 1000, dy, maxY: 3000, headerBottom: -700, barHeight: BAR });
// En el inicio de la grilla, con la barra a la vista.
const atGridStart = (dy: number) => {
  const y = gridStartOffset(HEADER, BAR);
  return { y, dy, maxY: 3000, headerBottom: HEADER - y, barHeight: BAR };
};

describe('quickReturnStep', () => {
  it('al bajar esconde la barra siguiendo al dedo', () => {
    expect(quickReturnStep(SHOWN, mid(35))).toEqual({ hide: 0.25, upTravel: 0, revealing: false });
    expect(quickReturnStep({ ...HIDDEN, hide: 0.9 }, mid(50)).hide).toBe(1);
  });

  it('subir menos que el umbral no la muestra', () => {
    const step = quickReturnStep(HIDDEN, mid(-(REVEAL_AFTER - 1)));
    expect(step.hide).toBeNull();
    expect(step.upTravel).toBe(REVEAL_AFTER - 1);
  });

  it('subir un poco (sumando eventos) la muestra una sola vez', () => {
    const first = quickReturnStep(HIDDEN, mid(-10));
    const second = quickReturnStep({ ...HIDDEN, upTravel: first.upTravel }, mid(-10));
    expect(second).toEqual({ hide: 'reveal', upTravel: 20, revealing: true });
    const third = quickReturnStep({ ...HIDDEN, hide: 0.4, upTravel: 20, revealing: true }, mid(-10));
    expect(third.hide).toBeNull(); // la animación ya está en curso
  });

  it('bajar reinicia lo subido', () => {
    expect(quickReturnStep({ ...HIDDEN, upTravel: 12 }, mid(3)).upTravel).toBe(0);
  });

  it('en el inicio de la grilla la barra se queda: el encabezado completo está entero detrás de ella', () => {
    expect(quickReturnStep(SHOWN, atGridStart(0)).hide).toBeNull();
    expect(quickReturnStep(SHOWN, atGridStart(-REVEAL_AFTER)).hide).toBeNull();
  });

  it('si el encabezado completo asoma debajo de la barra, la barra se funde una sola vez', () => {
    const peeking = { ...atGridStart(-4), headerBottom: BAR - BAR_BOTTOM_PAD + 4 };
    expect(quickReturnStep(SHOWN, peeking)).toEqual({ hide: 'dissolve', upTravel: 0, revealing: false });
    expect(quickReturnStep({ ...SHOWN, dissolving: true }, peeking).hide).toBeNull();
    expect(quickReturnStep(HIDDEN, peeking).hide).toBeNull(); // ya estaba escondida
  });

  it('arriba de todo la barra no aparece aunque se suba', () => {
    const atTop = { y: 0, dy: -30, maxY: 3000, headerBottom: HEADER, barHeight: BAR };
    expect(quickReturnStep(HIDDEN, atTop).hide).toBeNull();
  });

  it('ignora el rebote del final de la lista', () => {
    expect(quickReturnStep(HIDDEN, { y: 3000, dy: -40, maxY: 3000, headerBottom: -2700, barHeight: BAR }).hide).toBeNull();
  });

  it('sin medir la barra no hace nada', () => {
    expect(quickReturnStep(HIDDEN, { ...mid(-40), barHeight: 0 }).hide).toBeNull();
  });
});

describe('gridStartOffset', () => {
  it('deja la primera fila justo debajo de la barra y el segmentado grande detrás del chico', () => {
    const y = gridStartOffset(HEADER, BAR);
    expect(HEADER - y).toBe(BAR - BAR_BOTTOM_PAD); // borde inferior del encabezado completo, detrás de la barra
    const gridTopPad = 20;
    expect(HEADER + gridTopPad - y).toBe(BAR + gridTopPad - BAR_BOTTOM_PAD); // primera fila, 12 pt debajo de la barra
  });

  it('nunca es negativo', () => {
    expect(gridStartOffset(50, BAR)).toBe(0);
  });
});

describe('snapTarget', () => {
  it('termina el movimiento hacia el lado más cercano', () => {
    expect(snapTarget(0.3)).toBe(0);
    expect(snapTarget(0.7)).toBe(1);
    expect(snapTarget(0)).toBeNull();
    expect(snapTarget(1)).toBeNull();
  });
});

describe('barra compacta', () => {
  it('se desplaza según hide', () => {
    expect(barOffset(0, BAR)).toBe(-0);
    expect(barOffset(0.5, BAR)).toBe(-70);
    expect(barOffset(1, BAR)).toBe(-BAR);
    expect(barOffset(0, 0)).toBe(-1000); // sin medir: fuera de la pantalla
  });

  it('está a la vista solo si no está escondida ni fundida', () => {
    expect(barIsShown(0, 1, BAR)).toBe(true);
    expect(barIsShown(1, 1, BAR)).toBe(false);
    expect(barIsShown(0, 0, BAR)).toBe(false);
    expect(barIsShown(0, 1, 0)).toBe(false);
  });
});

describe('scroll por código', () => {
  it('reconoce el scroll pedido al filtrar y no otro', () => {
    expect(isProgrammaticScroll(212, 212)).toBe(true);
    expect(isProgrammaticScroll(212.4, 212)).toBe(true);
    expect(isProgrammaticScroll(180, 212)).toBe(false);
    expect(isProgrammaticScroll(212, null)).toBe(false);
  });
});

describe('encabezado completo y área segura', () => {
  it('el encabezado sube con la grilla y no baja en el rebote', () => {
    expect(headerOffset(-40, 320)).toBe(-0);
    expect(headerOffset(100, 320)).toBe(-100);
    expect(headerOffset(900, 320)).toBe(-320);
  });

  it('el fondo del reloj aparece cuando el encabezado se va', () => {
    expect(statusBackdropOpacity(200, 59)).toBe(0);
    expect(statusBackdropOpacity(0, 59)).toBe(1);
    expect(statusBackdropOpacity(-300, 59)).toBe(1);
    expect(statusBackdropOpacity(-300, 0)).toBe(0); // web: no hay área segura
  });
});
