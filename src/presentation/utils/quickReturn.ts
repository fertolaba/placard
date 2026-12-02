/**
 * Lógica del encabezado "aparece al subir" (quick return) de Mi Pilchapp.
 * Son funciones puras marcadas como worklet: corren en el hilo nativo dentro del scroll y se pueden testear en Jest.
 *
 * `hide` va de 0 (barra compacta entera a la vista) a 1 (escondida arriba).
 * `headerBottom` es dónde queda en pantalla el borde inferior del encabezado completo (alto del encabezado − scroll).
 */

/** Cuánto hay que subir (en pt) para que aparezca la barra compacta. */
export const REVEAL_AFTER = 16;
/** Aire debajo de los filtros de la barra compacta: así su segmentado coincide con el del encabezado completo. */
export const BAR_BOTTOM_PAD = 8;
/** Tramo (en pt) en el que la barra se funde con el encabezado completo cuando éste vuelve a entrar. */
export const BAR_FADE = 40;

export interface QuickReturnState {
  hide: number;
  upTravel: number; // lo que se lleva subido desde el último movimiento hacia abajo
  revealing: boolean; // ya se pidió mostrar la barra: no se vuelve a lanzar la animación en cada evento
}

export interface QuickReturnScroll {
  y: number;
  dy: number;
  maxY: number; // máximo scroll posible: más allá es el rebote del final
  headerBottom: number;
  barHeight: number;
}

export interface QuickReturnStep {
  /** null = no tocar; número = fijar ya (sigue al dedo); 'reveal' = animar hasta mostrarla entera. */
  hide: number | 'reveal' | null;
  upTravel: number;
  revealing: boolean;
}

/** Dónde tiene que quedar el encabezado completo para que su segmentado quede justo debajo del de la barra. */
function alignAt(barHeight: number): number {
  'worklet';
  return barHeight - BAR_BOTTOM_PAD;
}

export function quickReturnStep(state: QuickReturnState, scroll: QuickReturnScroll): QuickReturnStep {
  'worklet';
  const unchanged: QuickReturnStep = { hide: null, upTravel: state.upTravel, revealing: state.revealing };
  if (scroll.barHeight <= 0) return unchanged;

  // El encabezado completo ya ocupa el lugar de la barra: la barra queda escondida, lista para la próxima subida.
  if (scroll.headerBottom >= alignAt(scroll.barHeight)) {
    return { hide: state.hide === 1 ? null : 1, upTravel: 0, revealing: false };
  }
  // Rebote de iOS arriba o abajo de todo: no es un gesto del usuario.
  if (scroll.y <= 0 || scroll.y >= scroll.maxY) return unchanged;

  if (scroll.dy > 0) {
    const hide = Math.min(1, state.hide + scroll.dy / scroll.barHeight); // al bajar se esconde siguiendo al dedo
    return { hide: hide === state.hide ? null : hide, upTravel: 0, revealing: false };
  }
  if (scroll.dy < 0) {
    const upTravel = state.upTravel - scroll.dy;
    if (!state.revealing && state.hide > 0 && upTravel >= REVEAL_AFTER) return { hide: 'reveal', upTravel, revealing: true };
    return { hide: null, upTravel, revealing: state.revealing };
  }
  return unchanged;
}

/** Al soltar el dedo, una barra a medio camino termina de mostrarse o de esconderse. */
export function snapTarget(hide: number): 0 | 1 | null {
  'worklet';
  if (hide <= 0 || hide >= 1) return null;
  return hide < 0.5 ? 0 : 1;
}

/** Posición y opacidad de la barra compacta. */
export function barVisuals(hide: number, headerBottom: number, barHeight: number): { translateY: number; opacity: number } {
  'worklet';
  if (barHeight <= 0) return { translateY: -1000, opacity: 0 }; // todavía sin medir: fuera de la pantalla
  const end = alignAt(barHeight);
  const fade = Math.min(1, Math.max(0, (headerBottom - (end - BAR_FADE)) / BAR_FADE));
  const effective = fade >= 1 ? 1 : Math.min(1, Math.max(0, hide));
  return { translateY: -barHeight * effective, opacity: 1 - fade };
}

/** La barra está (aunque sea en parte) a la vista. */
export function barIsShown(hide: number, headerBottom: number, barHeight: number): boolean {
  'worklet';
  const { translateY, opacity } = barVisuals(hide, headerBottom, barHeight);
  return opacity > 0 && translateY > -barHeight;
}

/** Fondo detrás del reloj y la Dynamic Island: aparece cuando el encabezado completo ya se fue por arriba. */
export function statusBackdropOpacity(headerBottom: number, topInset: number): number {
  'worklet';
  if (topInset <= 0) return 0;
  return Math.min(1, Math.max(0, 1 - headerBottom / topInset));
}

/** El encabezado completo sube junto con la grilla hasta desaparecer (en el rebote de arriba se queda quieto). */
export function headerOffset(y: number, headerHeight: number): number {
  'worklet';
  return -Math.min(Math.max(y, 0), headerHeight);
}
