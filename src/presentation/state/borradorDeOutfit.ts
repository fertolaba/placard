import { useCallback, useSyncExternalStore } from 'react';
import type { Armado } from '../outfits/armado';

/**
 * Lo que quedó a medio armar en "Armá tu outfit": vive en memoria mientras la app esté abierta. Hay uno por cada outfit que se edita y
 * uno para el nuevo ('' en la clave), y cada cuenta tiene los suyos: otra nunca los ve.
 */
const borradores = new Map<string, Map<string, Armado>>();
const listeners = new Set<() => void>();

const avisar = () => listeners.forEach((listener) => listener());

export const leerBorrador = (cuenta: string | null, propioId: string | null): Armado | null =>
  borradores.get(cuenta ?? '')?.get(propioId ?? '') ?? null;

export function escribirBorrador(cuenta: string | null, propioId: string | null, armado: Armado): void {
  if (leerBorrador(cuenta, propioId) === armado) return;
  const suyos = borradores.get(cuenta ?? '') ?? new Map<string, Armado>();
  suyos.set(propioId ?? '', armado);
  borradores.set(cuenta ?? '', suyos);
  avisar();
}

export function olvidarBorrador(cuenta: string | null, propioId: string | null): void {
  if (borradores.get(cuenta ?? '')?.delete(propioId ?? '')) avisar();
}

function suscribir(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useBorradorDeOutfit(cuenta: string | null, propioId: string | null): Armado | null {
  const leer = useCallback(() => leerBorrador(cuenta, propioId), [cuenta, propioId]);
  return useSyncExternalStore(suscribir, leer, leer);
}
