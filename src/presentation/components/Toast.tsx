import { memo, useEffect } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text } from 'react-native';
import Animated, { FadeInDown, FadeInUp, FadeOutDown, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOutfitsTheme } from '../outfits/outfitsTheme';
import { toastColors } from './toastColors';

export interface ToastAction {
  label: string; // "Deshacer"
  accessibilityLabel: string; // qué hace, para VoiceOver: "Deshacer: volver a mostrar la idea descartada"
  onPress: () => void;
}

interface Props {
  message: string;
  action?: ToastAction;
  /**
   * 'bottom' (por defecto): arriba del botón flotante luna/sol. 'top': debajo del área segura de arriba, para
   * pantallas donde abajo hay controles que no se pueden tapar (los botones del mazo de Outfits).
   */
  placement?: 'top' | 'bottom';
}

/** Aviso corto del tema, con una acción opcional. Quien lo muestra decide cuándo se va. */
export const Toast = memo(function Toast({ message, action, placement = 'bottom' }: Props) {
  const { scheme, reducedMotion } = useOutfitsTheme();
  const insets = useSafeAreaInsets();
  const colors = toastColors(scheme);
  const top = placement === 'top';
  // En iOS el rol "alert" no hace que VoiceOver lo lea (en Android lo lee accessibilityLiveRegion): se anuncia a mano,
  // en cola para no cortar lo que esté leyendo (por ejemplo, el botón que se acaba de tocar).
  const announcement = action ? `${message}. Podés tocar ${action.label}.` : message;
  useEffect(() => {
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibilityWithOptions(announcement, { queue: true });
  }, [announcement]);
  return (
    <Animated.View
      entering={reducedMotion ? undefined : (top ? FadeInUp : FadeInDown).duration(200)}
      exiting={reducedMotion ? undefined : (top ? FadeOutUp : FadeOutDown).duration(200)}
      style={[styles.toast, top ? { top: insets.top + 8 } : styles.bottom, action ? styles.withAction : null, { backgroundColor: colors.background }]}
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
    >
      <Text style={[styles.message, { color: colors.text }]} numberOfLines={2}>
        {message}
      </Text>
      {action ? (
        <Pressable onPress={action.onPress} accessibilityRole="button" accessibilityLabel={action.accessibilityLabel} style={styles.action}>
          <Text style={[styles.actionLabel, { color: colors.action }]}>{action.label}</Text>
        </Pressable>
      ) : null}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    minHeight: 52,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    boxShadow: '0px 8px 20px rgba(0,0,0,0.25)',
  },
  bottom: { bottom: 72 }, // arriba del botón flotante, que si no tapa la acción
  withAction: { paddingRight: 6 },
  message: { flexShrink: 1, fontSize: 15, fontWeight: '600', paddingVertical: 8 },
  action: { minWidth: 44, minHeight: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  actionLabel: { fontSize: 15, fontWeight: '700' },
});
