import { useCallback, useSyncExternalStore } from 'react';
import type { FondoDeFoto, FotoDePrenda } from '../../domain/services/FondoDeFoto';
import { fondoDeFoto, pedirFondo } from '../state/fondosDeFotos';

/** Qué fondo tiene la foto de una prenda. null mientras no se sabe, si no tiene foto o si no se pudo leer. */
export function useFondoDePrenda({ id, photoRef, imageUri }: FotoDePrenda): FondoDeFoto | null {
  // Por sus datos y no por el objeto: uno armado al dibujar es nuevo cada vez, y volvería a hacer la cola.
  const suscribir = useCallback((listener: () => void) => pedirFondo({ id, photoRef, imageUri }, listener), [id, photoRef, imageUri]);
  const leer = () => fondoDeFoto({ id, photoRef, imageUri });
  return useSyncExternalStore(suscribir, leer, leer);
}
