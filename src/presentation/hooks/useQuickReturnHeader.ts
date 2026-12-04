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
  barOffset,
  gridStartOffset,
  headerOffset,
  isProgrammaticScroll,
  quickReturnStep,
  snapTarget,
  statusBackdropOpacity,
} from '../utils/quickReturn';

// Entra y sale deslizándose, rápido al principio y frenando suave, sin pasarse.
const SLIDE = { duration: 200, easing: Easing.out(Easing.cubic) };
// Cuando el encabezado completo vuelve a asomar, la barra se funde con él.
const DISSOLVE = { duration: 150, easing: Easing.out(Easing.cubic) };

/**
 * Encabezado "aparece al subir": el encabezado completo se va con la grilla y, al subir un poco
 * desde cualquier punto, baja una barra compacta con los filtros. Todo corre en el hilo nativo.
 */
export function useQuickReturnHeader(topInset: number, reducedMotion: boolean) {
  const scrollY = useSharedValue(0);
  const lastY = useSharedValue(0);
  const hide = useSharedValue(1);
  const barOpacity = useSharedValue(1);
  const upTravel = useSharedValue(0);
  const revealing = useSharedValue(false);
  const dissolving = useSharedValue(false);
  const programmaticTarget = useSharedValue<number | null>(null);
  const headerHeight = useSharedValue(0);
  const barHeight = useSharedValue(0);
  // Los altos también hacen falta en React: el espacio que deja la grilla arriba y el inicio de la grilla.
  const [measuredHeader, setMeasuredHeader] = useState(0);
  const [measuredBar, setMeasuredBar] = useState(0);
  const [barShown, setBarShown] = useState(false);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      const y = event.contentOffset.y;
      const dy = y - lastY.get();
      lastY.set(y);
      scrollY.set(y);
      // El reposicionamiento al filtrar no es un gesto: no muestra ni esconde la barra.
      const target = programmaticTarget.get();
      programmaticTarget.set(null);
      if (isProgrammaticScroll(y, target)) return;

      const step = quickReturnStep(
        { hide: hide.get(), upTravel: upTravel.get(), revealing: revealing.get(), dissolving: dissolving.get() },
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
      if (step.hide === 'dissolve') {
        if (reducedMotion) {
          hide.set(1);
          return;
        }
        dissolving.set(true);
        barOpacity.set(
          withTiming(0, DISSOLVE, (finished) => {
            if (!finished) return; // se volvió a mostrar a mitad de camino
            hide.set(1);
            barOpacity.set(1);
            dissolving.set(false);
          }),
        );
      } else if (step.hide === 'reveal') {
        dissolving.set(false);
        barOpacity.set(1);
        hide.set(reducedMotion ? 0 : withTiming(0, SLIDE));
      } else if (step.hide !== null) {
        hide.set(step.hide);
      }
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

  /** Vuelve al estado de arriba de todo (si la grilla no está, no llega ningún evento de scroll). */
  const reset = useCallback(() => {
    scrollY.set(0);
    lastY.set(0);
    hide.set(1);
    barOpacity.set(1);
    upTravel.set(0);
    revealing.set(false);
    dissolving.set(false);
    programmaticTarget.set(null);
  }, [scrollY, lastY, hide, barOpacity, upTravel, revealing, dissolving, programmaticTarget]);

  /** Muestra la barra compacta entera (deslizándose desde arriba). */
  const showBar = useCallback(() => {
    dissolving.set(false);
    barOpacity.set(1);
    revealing.set(true);
    upTravel.set(0);
    hide.set(reducedMotion ? 0 : withTiming(0, SLIDE));
  }, [dissolving, barOpacity, revealing, upTravel, hide, reducedMotion]);

  /** Avisa que la lista se va a mover por código a `offset`, para que ese scroll no cuente como gesto. */
  const markProgrammaticScroll = useCallback(
    (offset: number) => {
      programmaticTarget.set(offset);
      lastY.set(offset);
      scrollY.set(offset);
    },
    [programmaticTarget, lastY, scrollY],
  );

  /** Scroll actual y dónde empieza la grilla (justo debajo de la barra compacta). */
  const currentScroll = useCallback(() => scrollY.get(), [scrollY]);
  const gridStart = gridStartOffset(measuredHeader, measuredBar);

  const onHeaderLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const height = event.nativeEvent.layout.height;
      headerHeight.set(height);
      setMeasuredHeader((current) => (current === height ? current : height));
    },
    [headerHeight],
  );
  const onBarLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const height = event.nativeEvent.layout.height;
      barHeight.set(height);
      setMeasuredBar((current) => (current === height ? current : height));
    },
    [barHeight],
  );

  // Para lectores de pantalla: la barra escondida no se puede recorrer. Solo avisa a React cuando cambia.
  useAnimatedReaction(
    () => barIsShown(hide.get(), barOpacity.get(), barHeight.get()),
    (shown, previous) => {
      if (shown !== previous) scheduleOnRN(setBarShown, shown);
    },
  );

  const headerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: headerOffset(scrollY.get(), headerHeight.get()) }],
  }));
  const barStyle = useAnimatedStyle(() => ({
    opacity: barHeight.get() > 0 ? barOpacity.get() : 0,
    transform: [{ translateY: barOffset(hide.get(), barHeight.get()) }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({
    // Sin medir el encabezado todavía no se sabe dónde está: no tapa la escena ni un instante.
    opacity: headerHeight.get() > 0 ? statusBackdropOpacity(headerHeight.get() - scrollY.get(), topInset) : 0,
  }));

  return {
    scrollY,
    onScroll,
    reset,
    showBar,
    markProgrammaticScroll,
    currentScroll,
    gridStart,
    headerHeight: measuredHeader,
    barShown,
    onHeaderLayout,
    onBarLayout,
    headerStyle,
    barStyle,
    backdropStyle,
  };
}
