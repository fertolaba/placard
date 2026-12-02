import {
  BAR_BOTTOM_PAD,
  BAR_FADE,
  REVEAL_AFTER,
  barIsShown,
  barVisuals,
  headerOffset,
  quickReturnStep,
  snapTarget,
  statusBackdropOpacity,
  type QuickReturnState,
} from './quickReturn';

const BAR = 140; // alto de la barra compacta, con el área segura
const HIDDEN: QuickReturnState = { hide: 1, upTravel: 0, revealing: false };
const SHOWN: QuickReturnState = { hide: 0, upTravel: 0, revealing: true };
// En el medio de la lista: el encabezado completo quedó muy arriba.
const mid = (dy: number) => ({ y: 1000, dy, maxY: 3000, headerBottom: -700, barHeight: BAR });

describe('quickReturnStep', () => {
  it('al bajar esconde la barra siguiendo al dedo', () => {
    expect(quickReturnStep(SHOWN, mid(35))).toEqual({ hide: 0.25, upTravel: 0, revealing: false });
    expect(quickReturnStep({ hide: 0.9, upTravel: 0, revealing: false }, mid(50)).hide).toBe(1);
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
    const third = quickReturnStep({ hide: 0.4, upTravel: 20, revealing: true }, mid(-10));
    expect(third.hide).toBeNull(); // la animación ya está en curso
  });

  it('bajar reinicia lo subido', () => {
    expect(quickReturnStep({ hide: 1, upTravel: 12, revealing: false }, mid(3)).upTravel).toBe(0);
  });

  it('con el encabezado completo a la vista la barra queda escondida', () => {
    const atTop = { y: 0, dy: -30, maxY: 3000, headerBottom: 320, barHeight: BAR };
    expect(quickReturnStep(SHOWN, atTop)).toEqual({ hide: 1, upTravel: 0, revealing: false });
    const aligned = { y: 200, dy: -5, maxY: 3000, headerBottom: BAR - BAR_BOTTOM_PAD, barHeight: BAR };
    expect(quickReturnStep(SHOWN, aligned).hide).toBe(1);
  });

  it('ignora el rebote del final de la lista', () => {
    expect(quickReturnStep(HIDDEN, { y: 3000, dy: -40, maxY: 3000, headerBottom: -2700, barHeight: BAR }).hide).toBeNull();
  });

  it('sin medir la barra no hace nada', () => {
    expect(quickReturnStep(HIDDEN, { ...mid(-40), barHeight: 0 }).hide).toBeNull();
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

describe('barVisuals', () => {
  it('en el medio de la lista sigue a hide', () => {
    expect(barVisuals(0, -500, BAR)).toEqual({ translateY: -0, opacity: 1 });
    expect(barVisuals(1, -500, BAR)).toEqual({ translateY: -BAR, opacity: 1 });
  });

  it('se funde cuando vuelve el encabezado completo, sin duplicarse', () => {
    const end = BAR - BAR_BOTTOM_PAD;
    expect(barVisuals(0, end - BAR_FADE / 2, BAR).opacity).toBeCloseTo(0.5);
    expect(barVisuals(0, end, BAR)).toEqual({ translateY: -BAR, opacity: 0 });
    expect(barIsShown(0, end, BAR)).toBe(false);
    expect(barIsShown(0, -500, BAR)).toBe(true);
    expect(barIsShown(1, -500, BAR)).toBe(false);
  });

  it('sin medir queda fuera de la pantalla', () => {
    expect(barVisuals(0, -500, 0).opacity).toBe(0);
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
