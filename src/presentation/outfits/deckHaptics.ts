import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

type Impact = (style: Haptics.ImpactFeedbackStyle) => Promise<void>;

/**
 * Háptica del mazo "Por color". En web no hace nada (expo-haptics vibraría con navigator.vibrate); en iOS y Android,
 * si el dispositivo no puede vibrar la promesa falla en silencio: la decisión se registra igual.
 */
export function createDeckHaptics(os: string, impact: Impact) {
  const play = (style: Haptics.ImpactFeedbackStyle) => {
    if (os === 'web') return;
    impact(style).catch(() => undefined);
  };
  return {
    /** Guardar = impacto medio; descartar ("Otra idea") = impacto leve. Vale para el swipe y para los botones. */
    decision: (decision: 'save' | 'skip') =>
      play(decision === 'save' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light),
    /** Un toque leve al cruzar el umbral de decisión mientras se arrastra (una vez por cruce). */
    threshold: () => play(Haptics.ImpactFeedbackStyle.Light),
  };
}

const deckHaptics = createDeckHaptics(Platform.OS, Haptics.impactAsync);

export const decisionHaptic = deckHaptics.decision;
export const thresholdHaptic = deckHaptics.threshold;
