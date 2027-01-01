import { useIsFocused } from 'expo-router';
import { useReducedMotion } from 'react-native-reanimated';
import { useAppState } from '../hooks/useAppState';

/** Las animaciones de la escena corren solo con la pantalla enfocada, la app adelante y sin "reducir movimiento". */
export function useSceneActive(): boolean {
  const focused = useIsFocused();
  const reducedMotion = useReducedMotion();
  const appState = useAppState();
  return focused && appState === 'active' && !reducedMotion;
}
