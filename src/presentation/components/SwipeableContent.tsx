import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { PanResponder, View } from 'react-native';
import { resolveSwipe, type SwipeDirection } from '../utils/swipe';

interface Props {
  onSwipe: (direction: SwipeDirection) => void;
  /** Si el gesto que está empezando es para deslizar; sin valor, siempre. Por ejemplo, no lo es sobre una fila que ya se desliza sola. */
  puedeEmpezar?: () => boolean;
  children: ReactNode;
}

/**
 * Detecta deslizamientos horizontales sobre su contenido sin molestar al scroll vertical ni a los toques.
 * La transición al cambiar de categoría la hace la grilla (fundido), no este componente.
 */
export function SwipeableContent({ onSwipe, puedeEmpezar, children }: Props) {
  const onSwipeRef = useRef(onSwipe);
  const puedeEmpezarRef = useRef(puedeEmpezar);
  useEffect(() => {
    onSwipeRef.current = onSwipe; // siempre usa la última versión de la función
    puedeEmpezarRef.current = puedeEmpezar;
  }, [onSwipe, puedeEmpezar]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        // Solo toma el control cuando el dedo se mueve claramente hacia los costados.
        onMoveShouldSetPanResponderCapture: (_event, gesture) =>
          Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 2 && (puedeEmpezarRef.current?.() ?? true),
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_event, gesture) => {
          const direction = resolveSwipe(gesture.dx, gesture.dy, gesture.vx);
          if (direction) onSwipeRef.current(direction);
        },
      }),
    [],
  );

  return (
    <View style={{ flex: 1 }} {...panResponder.panHandlers}>
      {children}
    </View>
  );
}
