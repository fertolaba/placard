/** Los tiempos que comparten los pasos de la función. Todos los "hasta" se cuentan desde que llegó el pedido. */

/** Hasta cuándo se espera a la IA: lo que falta para el máximo es para guardar y cerrar. */
export const HASTA_LA_IA_MS = 48_000;
/** Hasta cuándo se espera lo que está haciendo otra persona. Si el otro falla, queda tiempo para hacerlo acá. */
export const HASTA_OTRO_PEDIDO_MS = 36_000;
export const ENTRE_CONSULTAS_MS = 1_500;
export const PARA_CERRAR_MS = 4_000;
/** Con menos que esto no se empieza: se gastaría una consulta que no llega a contestar. */
const MINIMO_PARA_UN_PASO_MS = 5_000;

/** Cuánto dura la reserva de quien está buscando las fotos o eligiendo los looks. Si se corta por el camino, vence sola. */
export const RESERVA_MS = 2 * 60_000;
/** Hasta qué fecha se toma como una reserva. El margen es porque los relojes de dos servidores pueden no coincidir. */
const LOOKS_EN_CURSO_MS = RESERVA_MS + 30_000;
export const HORA_MS = 60 * 60_000;
/** Cuánto sirven las fotos encontradas: pasado un mes, sus miniaturas ya no están. */
export const VIDA_CANDIDATAS_MS = 25 * 24 * HORA_MS;
/** Hasta cuándo se completa una tanda que todavía no encontró ninguna foto. Después se empieza de nuevo: lo que quedó a medias es viejo. */
export const VIDA_TANDA_SIN_FOTOS_MS = 2 * 24 * HORA_MS;

const SEGUNDO_MS = 1_000;
const MARCA_DE_RESERVA_MS = 1;

/**
 * Hasta cuándo dura una reserva que empieza `ahora`. Se guarda en el mismo lugar que las esperas de cuando algo falló, y a una
 * espera también le puede faltar poco: las reservas terminan en un milisegundo suelto y las esperas, en un segundo justo.
 */
export const reservaDesde = (ahora: Date): Date =>
  new Date(Math.floor((ahora.getTime() + RESERVA_MS) / SEGUNDO_MS) * SEGUNDO_MS + MARCA_DE_RESERVA_MS);

/** La fecha de dentro de `ms`, escrita como una espera. */
export const esperaDesde = (ahora: Date, ms: number): Date => new Date(Math.ceil((ahora.getTime() + ms) / SEGUNDO_MS) * SEGUNDO_MS);

/** Si esa fecha es la reserva de alguien que lo está haciendo ahora: conviene esperar su resultado. */
export function estaEnCurso(hasta: Date | null, ahora: Date): boolean {
  const falta = (hasta?.getTime() ?? 0) - ahora.getTime();
  return falta > 0 && falta <= LOOKS_EN_CURSO_MS && hasta?.getUTCMilliseconds() === MARCA_DE_RESERVA_MS;
}

/**
 * Una espera de las versiones anteriores de la función, que eran de 20 horas para cualquier falla: ya no vale. Se la reconoce
 * porque no termina en un segundo justo. Las que están por vencer no se tocan: pueden ser una reserva de aquellas.
 */
export function esEsperaVieja(hasta: Date, ahora: Date): boolean {
  return hasta.getTime() - ahora.getTime() > LOOKS_EN_CURSO_MS && hasta.getUTCMilliseconds() !== 0;
}

const HORAS_ARGENTINA = -3; // sin horario de verano

export type Dia = readonly [anio: number, mes: number, dia: number];

/** El día de hoy en Argentina, esté donde esté el servidor. */
export function diaEnArgentina(ahora: Date): Dia {
  const local = new Date(ahora.getTime() + HORAS_ARGENTINA * HORA_MS);
  return [local.getUTCFullYear(), local.getUTCMonth() + 1, local.getUTCDate()];
}

/** Cuándo empieza el próximo día en Argentina: ahí se renuevan los intentos. */
export function proximaMedianoche(ahora: Date): Date {
  const [anio, mes, dia] = diaEnArgentina(ahora);
  return new Date(Date.UTC(anio, mes - 1, dia + 1) - HORAS_ARGENTINA * HORA_MS);
}

export class TiempoAgotado extends Error {
  readonly code = 'tiempo';
}

/** Lo que dure `tarea`, pero no más de `ms`. La tarea sigue sola: por eso cada una cierra lo que abrió. */
export async function conTope<T>(tarea: Promise<T>, ms: number): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new TiempoAgotado('Se acabó el tiempo del pedido.')), Math.max(0, ms));
  });
  try {
    return await Promise.race([tarea, tope]);
  } finally {
    clearTimeout(reloj);
  }
}

/** Para lo que gasta un cupo: si ya no hay tiempo para que conteste, ni se pide. */
export async function siHayTiempo<T>(tarea: () => Promise<T>, ms: number): Promise<T> {
  if (ms < MINIMO_PARA_UN_PASO_MS) throw new TiempoAgotado('No queda tiempo para otro paso.');
  return conTope(tarea(), ms);
}

/** Las cuentas de tiempo de un pedido que llegó en `inicio`. */
export function crearReloj(now: () => Date) {
  const pasaron = (inicio: number) => now().getTime() - inicio;
  return {
    pasaron,
    quedan: (inicio: number, hasta: number) => hasta - pasaron(inicio),
    /** La fecha de dentro de `ms`; con un número negativo, la de antes. */
    fechaA: (ms: number) => new Date(now().getTime() + ms),
  };
}
