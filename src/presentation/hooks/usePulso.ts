import { useEffect } from 'react';
import { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

const PULSO = { duration: 800, easing: Easing.inOut(Easing.sin) };
const OPACIDAD_MINIMA = 0.45;

/** Estilo para lo que todavía está llegando: un pulso suave. Con "reducir movimiento" queda quieto. */
export function usePulso(activo = true) {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (!activo || reducedMotion) return;
    opacity.set(withRepeat(withTiming(OPACIDAD_MINIMA, PULSO), -1, true));
    return () => {
      cancelAnimation(opacity);
      opacity.set(1);
    };
  }, [activo, reducedMotion, opacity]);

  return useAnimatedStyle(() => ({ opacity: opacity.get() }));
}
