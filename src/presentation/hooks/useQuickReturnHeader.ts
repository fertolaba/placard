import { useCallback, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import {
  Easing,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  barIsShown,
  barVisuals,
  headerOffset,
  quickReturnStep,
  snapTarget,
  statusBackdropOpacity,
} from '../utils/quickReturn';

// Entra y sale deslizándose, rápido al principio y frenando suave, sin pasarse.
const SLIDE = { duration: 200, easing: Easing.out(Easing.cubic) };

/**
 * Encabezado "aparece al subir": el encabezado completo se va con la grilla y, al subir un poco
 * desde cualquier punto, baja una barra compacta con los filtros. Todo corre en el hilo nativo.
 */
export function useQuickReturnHeader(topInset: number, reducedMotion: boolean) {
  const scrollY = useSharedValue(0);
  const lastY = useSharedValue(0);
  const hide = useSharedValue(1);
  const upTravel = useSharedValue(0);
  const revealing = useSharedValue(false);
  const headerHeight = useSharedValue(0);
  const barHeight = useSharedValue(0);
  // El alto del encabezado también hace falta en React: es el espacio que deja la grilla arriba.
  const [measuredHeader, setMeasuredHeader] = useState(0);
  const [barShown, setBarShown] = useState(false);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      const y = event.contentOffset.y;
      const dy = y - lastY.get();
      lastY.set(y);
      scrollY.set(y);
      const step = quickReturnStep(
        { hide: hide.get(), upTravel: upTravel.get(), revealing: revealing.get() },
        {
          y,
          dy,
          maxY: Math.max(0, event.contentSize.height - event.layoutMeasurement.height),
          headerBottom: headerHeight.get() - y,
          barHeight: barHeight.get(),
        },
      );
      upTravel.set(step.upTravel);
      revealing.set(step.revealing);
      if (step.hide === 'reveal') hide.set(reducedMotion ? 0 : withTiming(0, SLIDE));
      else if (step.hide !== null) hide.set(step.hide);
    },
    onEndDrag: () => {
      const target = snapTarget(hide.get());
      if (target === null) return;
      revealing.set(target === 0);
      hide.set(reducedMotion ? target : withTiming(target, SLIDE));
    },
    onMomentumEnd: () => {
      const target = snapTarget(hide.get());
      if (target === null) return;
      revealing.set(target === 0);
      hide.set(reducedMotion ? target : withTiming(target, SLIDE));
    },
  });

  /** Vuelve al estado de arriba de todo (al filtrar, o si la grilla no está). */
  const reset = useCallback(() => {
    scrollY.set(0);
    lastY.set(0);
    hide.set(1);
    upTravel.set(0);
    revealing.set(false);
  }, [scrollY, lastY, hide, upTravel, revealing]);

  const onHeaderLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const height = event.nativeEvent.layout.height;
      headerHeight.set(height);
      setMeasuredHeader((current) => (current === height ? current : height));
    },
    [headerHeight],
  );
  const onBarLayout = useCallback((event: LayoutChangeEvent) => barHeight.set(event.nativeEvent.layout.height), [barHeight]);

  // Para lectores de pantalla: la barra escondida no se puede recorrer. Solo avisa a React cuando cambia.
  useAnimatedReaction(
    () => barIsShown(hide.get(), headerHeight.get() - scrollY.get(), barHeight.get()),
    (shown, previous) => {
      if (shown !== previous) scheduleOnRN(setBarShown, shown);
    },
  );

  const headerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: headerOffset(scrollY.get(), headerHeight.get()) }],
  }));
  const barStyle = useAnimatedStyle(() => {
    const { translateY, opacity } = barVisuals(hide.get(), headerHeight.get() - scrollY.get(), barHeight.get());
    return { opacity, transform: [{ translateY }] };
  });
  const backdropStyle = useAnimatedStyle(() => ({
    // Sin medir el encabezado todavía no se sabe dónde está: no tapa la escena ni un instante.
    opacity: headerHeight.get() > 0 ? statusBackdropOpacity(headerHeight.get() - scrollY.get(), topInset) : 0,
  }));

  return {
    scrollY,
    onScroll,
    reset,
    headerHeight: measuredHeader,
    barShown,
    onHeaderLayout,
    onBarLayout,
    headerStyle,
    barStyle,
    backdropStyle,
  };
}
