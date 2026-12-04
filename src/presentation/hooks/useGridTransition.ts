import { useCallback, useEffect, useRef, useState } from 'react';
import { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { Garment } from '../../domain/entities/Garment';

type Status = 'loading' | 'ready' | 'error';

// La grilla vieja se va rápido; la nueva entra un poco más lenta, volviendo a su lugar. Sin rebote.
const FADE_OUT = { duration: 120, easing: Easing.out(Easing.cubic) };
const FADE_IN = { duration: 180, easing: Easing.out(Easing.cubic) };
const SHIFT = 8; // pt que baja la grilla mientras se desvanece

interface Live {
  garments: Garment[];
  status: Status;
  loadedKey: string | null; // a qué filtro corresponden garments/status
}

export interface ShownGrid<F> {
  key: string;
  filter: F;
  garments: Garment[];
  status: Status;
  swap: number; // cuántas veces se cambió la grilla con fundido
}

/**
 * Cambio de filtro con fundido: la grilla actual se desvanece, mientras está invisible se cambian los datos
 * y se reposiciona el scroll (`onSwap`), y después aparece la nueva. Así no se ve ningún salto.
 * Hay que llamar a `fadeOut` justo antes de cambiar el filtro.
 */
export function useGridTransition<F>(filter: F, filterKey: string, live: Live, reducedMotion: boolean, onSwap: () => void) {
  const [shown, setShown] = useState<ShownGrid<F>>({ key: filterKey, filter, garments: live.garments, status: live.status, swap: 0 });
  const [pendingId, setPendingId] = useState(0);
  const [fadedId, setFadedId] = useState<number | null>(null);
  const seq = useRef(0);
  const opacity = useSharedValue(1);
  const shift = useSharedValue(0);

  if (fadedId !== null && fadedId === pendingId && (shown.key === filterKey || live.loadedKey === filterKey)) {
    // La grilla vieja ya es invisible y están los datos del filtro nuevo (o se volvió al que se veía): se cambia.
    setFadedId(null);
    setShown(
      shown.key === filterKey
        ? { ...shown, swap: shown.swap + 1 }
        : { key: filterKey, filter, garments: live.garments, status: live.status, swap: shown.swap + 1 },
    );
  } else if (live.loadedKey === shown.key && (live.garments !== shown.garments || live.status !== shown.status)) {
    // Mismo filtro que se ve (recarga, prenda nueva o editada): se actualiza directo, sin fundido.
    setShown({ ...shown, garments: live.garments, status: live.status });
  }

  const fadeOut = useCallback(() => {
    const id = ++seq.current;
    setPendingId(id);
    if (reducedMotion || opacity.get() === 0) {
      opacity.set(0);
      setFadedId(id);
      return;
    }
    shift.set(withTiming(SHIFT, FADE_OUT));
    opacity.set(
      withTiming(0, FADE_OUT, (finished) => {
        if (finished) scheduleOnRN(setFadedId, id); // si otro filtro la interrumpió, ese avisa cuando termine
      }),
    );
  }, [reducedMotion, opacity, shift]);

  // Con la grilla nueva ya montada (todavía invisible): reposicionar y hacerla aparecer.
  const handledSwap = useRef(0);
  useEffect(() => {
    if (shown.swap === handledSwap.current) return;
    handledSwap.current = shown.swap;
    onSwap();
    if (reducedMotion) {
      shift.set(0);
      opacity.set(1);
      return;
    }
    shift.set(withTiming(0, FADE_IN));
    opacity.set(withTiming(1, FADE_IN));
  }, [shown.swap, onSwap, reducedMotion, opacity, shift]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ translateY: shift.get() }] }));

  return { shown, fadeOut, style };
}
