import { useEffect } from 'react';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { makeStyles } from '../../theme/makeStyles';

const SCAN = { duration: 1800, easing: Easing.inOut(Easing.sin) };
const HALO = 24; // la línea sobra esto por lado: no se ven ni el salto del loop ni las puntas del halo, que se apagan
const PULSE = { duration: 800, easing: Easing.inOut(Easing.sin) };
const PULSE_MIN_OPACITY = 0.45;

/** Línea que recorre la foto mientras se analiza. El padre recorta (overflow hidden). */
export function ScanLine({ height }: { height: number }) {
  const styles = useStyles();
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) return;
    progress.set(withRepeat(withTiming(1, SCAN), -1));
    return () => cancelAnimation(progress);
  }, [reducedMotion, progress]);

  const moving = useAnimatedStyle(() => ({
    transform: [{ translateY: progress.get() * (height + HALO * 2) - HALO }],
  }));

  if (reducedMotion) return null;
  return <Animated.View style={[styles.scanLine, moving]} aria-hidden />;
}

/** Barra que ocupa el lugar de un dato mientras se detecta. */
export function ValuePlaceholder({ width }: { width: number }) {
  const styles = useStyles();
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (reducedMotion) return;
    opacity.set(withRepeat(withTiming(PULSE_MIN_OPACITY, PULSE), -1, true));
    return () => cancelAnimation(opacity);
  }, [reducedMotion, opacity]);

  const pulsing = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return <Animated.View style={[styles.placeholder, { width }, pulsing]} aria-hidden />;
}

const useStyles = makeStyles((colors) => ({
  // Centro claro para las fotos oscuras; filetes y halo terracota para el fondo blanco de la foto.
  scanLine: {
    position: 'absolute',
    top: 0,
    left: -HALO,
    right: -HALO,
    height: 5,
    borderTopWidth: 1.5,
    borderBottomWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.onPrimary,
    boxShadow: `0px 0px 16px 4px ${colors.primary}`,
    pointerEvents: 'none',
  },
  placeholder: { height: 14, maxWidth: '100%', borderRadius: 7, backgroundColor: colors.line },
}));
