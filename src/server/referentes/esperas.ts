/**
 * Cuándo se pueden volver a buscar las fotos de alguien. Cada intento gasta cupo del buscador, así que se cuentan entre todas
 * las cuentas: los de una ficha nueva, los de sus looks y los de "Elegir fotos". Funciones puras.
 */
import { BuscadorDeFotosError } from './buscadorDeFotos';
import type { OrigenDeFotos } from './busquedasDeLooks';
import { diaEnArgentina, esperaDesde, estaEnCurso, HORA_MS, proximaMedianoche, reservaDesde } from './tiempos';

export const MAX_INTENTOS_POR_DIA = 3;
/** Si falló por una demora, por la red o por cualquier otra cosa que se puede arreglar sola. */
export const ESPERA_SI_FALLA_MS = 10 * 60_000;
/** Sin cupo o con una clave que no sirve, probar enseguida daría lo mismo. No llega a un día para que alcance con volver a la misma hora. */
export const ESPERA_SIN_CUPO_MS = 20 * HORA_MS;

/** Lo que queda por pedir de una tanda. */
export interface LoQueFalta {
  faltan: OrigenDeFotos[]; // las que fallaron: solo esas se repiten. La página 1 de Pinterest trae detrás la 2
  siguiente?: string; // con qué se pide la página 2 de Pinterest, si es la que falta
  respaldoUsado?: true; // Google ya contestó: no se le pide de nuevo aunque sigan siendo pocas
  empezoSinFotos?: string; // ISO: cuándo empezó, si no había ninguna o estaban vencidas. Vale por un tiempo (ver tandas.ts)
}

/** Una tanda desde el principio. */
export const TODO_FALTA: LoQueFalta = { faltan: ['pinterest'] };

/** Cómo vienen las búsquedas de una persona. Se guarda con sus fotos. */
export interface ControlDeBusquedas extends LoQueFalta {
  dia: string; // el de los intentos, en Argentina ('2026-12-28'); vacío = nunca se contó ninguno
  intentos: number;
  proximo: Date | null; // no se busca antes: falló, o las está buscando alguien. null = se puede ya
}

export const SIN_INTENTOS: ControlDeBusquedas = { faltan: [], dia: '', intentos: 0, proximo: null };

const diaDeHoy = (ahora: Date): string => diaEnArgentina(ahora).map((parte) => String(parte).padStart(2, '0')).join('-');
const intentosDeHoy = ({ dia, intentos }: ControlDeBusquedas, ahora: Date): number => (dia === diaDeHoy(ahora) ? intentos : 0);

/** Por qué no se puede buscar ahora, y desde cuándo sí. */
export interface Bloqueo {
  motivo: 'en_curso' | 'tope' | 'espera';
  hasta: Date;
}

/** null = se puede buscar. */
export function bloqueoDe(control: ControlDeBusquedas, ahora: Date): Bloqueo | null {
  const { proximo } = control;
  if (proximo && estaEnCurso(proximo, ahora)) return { motivo: 'en_curso', hasta: esperaDesde(proximo, 0) };
  const enEspera = proximo !== null && proximo > ahora;
  if (intentosDeHoy(control, ahora) >= MAX_INTENTOS_POR_DIA) {
    const medianoche = proximaMedianoche(ahora);
    return { motivo: 'tope', hasta: enEspera && proximo > medianoche ? proximo : medianoche };
  }
  return enEspera ? { motivo: 'espera', hasta: proximo } : null;
}

/** Se anota antes de buscar: si la función se corta a la mitad, el intento cuenta igual y la reserva vence sola. */
export const conOtroIntento = (control: ControlDeBusquedas, ahora: Date): ControlDeBusquedas => ({
  ...control,
  dia: diaDeHoy(ahora),
  intentos: intentosDeHoy(control, ahora) + 1,
  proximo: reservaDesde(ahora),
});

/** Con la misma clave, otra búsqueda daría lo mismo. */
export const faltaCupo = (falla: unknown): boolean => falla instanceof BuscadorDeFotosError && (falla.code === 'sin_cupo' || falla.code === 'clave');

/**
 * Desde cuándo se puede repetir lo que falló. null = no falló nada. `anotado` ya cuenta este intento; si mientras tanto pasó la
 * medianoche, los de ayer no cuentan.
 */
export function proximoIntentoTras(fallas: readonly unknown[], anotado: ControlDeBusquedas, ahora: Date): Date | null {
  if (fallas.length === 0) return null;
  const espera = esperaDesde(ahora, fallas.some(faltaCupo) ? ESPERA_SIN_CUPO_MS : ESPERA_SI_FALLA_MS);
  const medianoche = proximaMedianoche(ahora);
  return intentosDeHoy(anotado, ahora) >= MAX_INTENTOS_POR_DIA && medianoche > espera ? medianoche : espera;
}
