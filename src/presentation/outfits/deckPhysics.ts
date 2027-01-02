/**
 * Física del mazo "Por color": funciones puras marcadas como worklet, así corren en el hilo nativo dentro del gesto
 * y se pueden testear en Jest.
 *
 * Unidades: todas las distancias van en unidades de la carta (las medidas de diseño, antes de achicarla
 * en pantallas bajas) y las velocidades en unidades de la carta por segundo. El gesto divide translationX y velocityX
 * por `MedidasDelMazo.gesto` antes de llamar acá: así el umbral que se ve (la etiqueta llena), el que vibra y el que
 * decide al soltar son el mismo punto de la carta en cualquier pantalla.
 */

/** Umbral de decisión: si soltás más allá de esta distancia, se decide. */
export const SWIPE_DISTANCE = 110;
/** Un tirón más rápido que esto decide aunque la carta no haya llegado al umbral. */
export const SWIPE_VELOCITY = 800;
/**
 * Histéresis del umbral: después de cruzarlo, hay que volver esta distancia hacia adentro para que se "rearme".
 * Evita que el dedo que tiembla justo en el borde vibre una y otra vez (y que la decisión parpadee).
 */
export const REARM_GAP = 8;
/** Hasta dónde viaja la carta al salir: fuera de la vista incluso con la rotación y la sombra, en cualquier ancho. */
export const EXIT_X = 620;
/** La salida dura según la velocidad del dedo, entre estos topes (los botones usan el máximo). */
export const EXIT_MIN_MS = 180;
export const EXIT_MAX_MS = 400;
/** Cuánto se acerca la carta de atrás mientras arrastrás la de arriba hasta el umbral (1 = su lugar entero). */
export const DRAG_LIFT = 0.5;

/** De qué lado del umbral está la carta: 1 = pasó a la derecha (guardar), -1 = a la izquierda (otra idea), 0 = adentro. */
export type Side = -1 | 0 | 1;
export type Direction = -1 | 1;

const clamp01 = (value: number) => {
  'worklet';
  return Math.min(1, Math.max(0, value));
};

/**
 * Zona del umbral con histéresis (un Schmitt trigger): se entra al cruzar SWIPE_DISTANCE y se sale recién al volver
 * por debajo de SWIPE_DISTANCE − REARM_GAP. `previous` es la zona del cuadro anterior del gesto.
 */
export function thresholdZone(x: number, previous: Side): Side {
  'worklet';
  if (x >= SWIPE_DISTANCE) return 1;
  if (x <= -SWIPE_DISTANCE) return -1;
  if (previous !== 0 && x * previous > SWIPE_DISTANCE - REARM_GAP) return previous;
  return 0;
}

/** Vibra una sola vez al cruzar el umbral hacia afuera; volver adentro solo rearma, sin vibrar. */
export function crossedOutward(previous: Side, next: Side): boolean {
  'worklet';
  return next !== 0 && next !== previous;
}

/**
 * Qué pasa al soltar. Del otro lado del umbral se decide para ese lado, salvo que el dedo vuelva rápido hacia el
 * centro (cambió de idea: la carta vuelve). Adentro del umbral, un tirón rápido decide hacia donde va el tirón.
 * 0 = la carta vuelve al centro.
 */
export function releaseDirection(velocityX: number, zone: Side): Side {
  'worklet';
  if (zone !== 0) return velocityX * zone <= -SWIPE_VELOCITY ? 0 : zone;
  if (Math.abs(velocityX) >= SWIPE_VELOCITY) return velocityX > 0 ? 1 : -1;
  return 0;
}

/**
 * Duración de la salida para la curva Easing.out(quad), que arranca a 2 × distancia / duración: con esta duración la
 * carta sale a la misma velocidad que traía el dedo. Sin velocidad hacia la salida (botones, o soltar quieto) usa
 * el máximo; un tirón muy rápido no baja del mínimo.
 */
export function exitDuration(fromX: number, direction: Direction, velocityX: number): number {
  'worklet';
  const distance = Math.max(0, EXIT_X - fromX * direction);
  const speed = Math.max(0, velocityX * direction); // solo cuenta la velocidad hacia el lado de la salida
  if (speed === 0) return EXIT_MAX_MS;
  const ms = ((2 * distance) / speed) * 1000;
  return Math.round(Math.min(EXIT_MAX_MS, Math.max(EXIT_MIN_MS, ms)));
}

/**
 * Velocidad inicial del resorte que devuelve la carta al centro: la del dedo solo si ya iba hacia el centro.
 * Si iba hacia afuera arranca quieta, así no se aleja más antes de volver (sin vaivén).
 */
export function returnVelocity(x: number, velocityX: number): number {
  'worklet';
  return x * velocityX < 0 ? velocityX : 0;
}

/** Avance del arrastre hacia el umbral, de 0 (en el centro) a 1 (en el umbral o más allá), para cualquier lado. */
export function dragProgress(x: number): number {
  'worklet';
  return clamp01(Math.abs(x) / SWIPE_DISTANCE);
}

/** Opacidad de la etiqueta de un lado ("Guardar" a la derecha, "Otra idea" a la izquierda): llena en el umbral. */
export function indicatorOpacity(x: number, direction: Direction): number {
  'worklet';
  return clamp01((x * direction) / SWIPE_DISTANCE);
}

/**
 * "Frente" del mazo mientras se arrastra la carta de arriba: su índice más lo que ya se acercaron las de atrás.
 * Cada carta se dibuja en el lugar `índice − frente`: así las de atrás suben de a poco con el arrastre.
 */
export function dragFront(topIndex: number, x: number): number {
  'worklet';
  return topIndex + DRAG_LIFT * dragProgress(x);
}

/** Lugar de una carta en la pila (0 = arriba). La de arriba nunca pasa de 0 aunque el frente ya la haya pasado. */
export function stackOf(cardIndex: number, front: number): number {
  'worklet';
  return Math.max(0, cardIndex - front);
}

/** Desde qué lugar se empieza a ver la idea de atrás: a la mitad del arrastre hasta el umbral ya está a la vista. */
export const UNCOVERED_AT = 0.75;

/** La tapa lisa de la carta de atrás: entera en su lugar de espera, y se va apenas empieza a subir. */
export function coverOpacity(stack: number): number {
  'worklet';
  return clamp01((stack - UNCOVERED_AT) / (1 - UNCOVERED_AT));
}

/**
 * Los bordes lisos de atrás están quietos en su lugar (1 o 2): la carta que sube deja ver el de abajo, igual a ella. Uno se va
 * cuando ya no queda ninguna idea para ese lugar.
 */
export function edgeOpacity(place: number, total: number, front: number): number {
  'worklet';
  return clamp01(total - front - place);
}

export type FrontMove = 'keep' | 'animate' | 'snap';

/**
 * Cómo llevar el frente al índice nuevo del mazo:
 * - 'keep': ya va hacia ahí (lo lanzó la carta que se fue al decidir).
 * - 'animate': avanzar o volver una carta (Deshacer): las de atrás suben o bajan suave.
 * - 'snap': mazo nuevo, volver a empezar o movimiento reducido: sin animación.
 */
export function frontMove(currentTarget: number, target: number, sameDeck: boolean, reducedMotion: boolean): FrontMove {
  'worklet';
  if (sameDeck && currentTarget === target) return 'keep';
  if (!sameDeck || reducedMotion || Math.abs(target - currentTarget) !== 1) return 'snap';
  return 'animate';
}
