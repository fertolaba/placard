import { useCallback, useSyncExternalStore } from 'react';
import type { Garment } from '../../domain/entities/Garment';
import type { FondoDeFoto } from '../../domain/services/FondoDeFoto';
import { fondoDeFoto, pedirFondo } from '../state/fondosDeFotos';

/** Qué fondo tiene la foto de una prenda. null mientras no se sabe, si no tiene foto o si no se pudo leer. */
export function useFondoDePrenda(garment: Garment | null): FondoDeFoto | null {
  const suscribir = useCallback((listener: () => void) => pedirFondo(garment, listener), [garment]);
  const leer = () => fondoDeFoto(garment);
  return useSyncExternalStore(suscribir, leer, leer);
}
