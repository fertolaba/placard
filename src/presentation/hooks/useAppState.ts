import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

function suscribir(listener: () => void): () => void {
  const subscription = AppState.addEventListener('change', listener);
  return () => subscription.remove();
}

const leer = () => AppState.currentState;

/** Si la app está adelante, atrás o cambiando. */
export const useAppState = () => useSyncExternalStore(suscribir, leer, leer);
