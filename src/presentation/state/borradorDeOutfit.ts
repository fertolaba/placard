import { useCallback, useSyncExternalStore } from 'react';
import type { Armado, PedidoDeArmar } from '../outfits/armado';

/**
 * Lo que quedó a medio armar en "Armá tu outfit": vive en memoria mientras la app esté abierta. Hay uno por cada outfit que se edita, uno
 * para el nuevo (`cual` null) y uno por cada vez que se abre con "Cambiar algo". Cada cuenta tiene los suyos: otra nunca los ve.
 */
const borradores = new Map<string, Map<string, Armado>>();
const listeners = new Set<() => void>();

const avisar = () => listeners.forEach((listener) => listener());

/** Cuál le toca a la pantalla. `entrada` es distinta cada vez que se entra: con una prenda fijada, o desde un guardado, siempre se empieza de cero. */
export const cualBorrador = ({ propioId, fijada, desdeId }: PedidoDeArmar, entrada: string): string | null =>
  fijada || desdeId ? `fijada ${entrada}` : propioId;

export const leerBorrador = (cuenta: string | null, cual: string | null): Armado | null =>
  borradores.get(cuenta ?? '')?.get(cual ?? '') ?? null;

export function escribirBorrador(cuenta: string | null, cual: string | null, armado: Armado): void {
  if (leerBorrador(cuenta, cual) === armado) return;
  const suyos = borradores.get(cuenta ?? '') ?? new Map<string, Armado>();
  suyos.set(cual ?? '', armado);
  borradores.set(cuenta ?? '', suyos);
  avisar();
}

export function olvidarBorrador(cuenta: string | null, cual: string | null): void {
  if (borradores.get(cuenta ?? '')?.delete(cual ?? '')) avisar();
}

function suscribir(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useBorradorDeOutfit(cuenta: string | null, cual: string | null): Armado | null {
  const leer = useCallback(() => leerBorrador(cuenta, cual), [cuenta, cual]);
  return useSyncExternalStore(suscribir, leer, leer);
}
