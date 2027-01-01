import { memo, useEffect } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, useWindowDimensions } from 'react-native';
import Animated, { FadeInDown, FadeInUp, FadeOutDown, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOutfitsTheme } from '../outfits/outfitsTheme';
import { toastEnVoz, type ToastAction } from './toastAction';
import { toastColors } from './toastColors';

const MAX_FONT_SCALE = 2;
const LETRA_GRANDE = 1.3; // desde acá, al lado del botón entrarían una o dos palabras por renglón

interface Props {
  message: string;
  action?: ToastAction;
  /**
   * 'bottom' (por defecto): arriba del botón flotante luna/sol. 'top': debajo del área segura de arriba, para
   * pantallas donde abajo hay controles que no se pueden tapar (los botones del mazo de Outfits).
   */
  placement?: 'top' | 'bottom';
  offset?: number; // con 'top', desde dónde, si no es justo debajo del área segura
  announced?: boolean; // quien lo muestra ya se lo hizo leer a VoiceOver
}

/** Aviso corto del tema, con una acción opcional. Quien lo muestra decide cuándo se va. */
export const Toast = memo(function Toast({ message, action, placement = 'bottom', offset, announced = false }: Props) {
  const { scheme, reducedMotion } = useOutfitsTheme();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const colors = toastColors(scheme);
  const top = placement === 'top';
  const stacked = action !== undefined && fontScale > LETRA_GRANDE;
  // En iOS el rol "alert" no hace que VoiceOver lo lea (en Android lo lee accessibilityLiveRegion): se anuncia a mano,
  // en cola para no cortar lo que esté leyendo (por ejemplo, el botón que se acaba de tocar).
  const announcement = announced ? null : toastEnVoz(message, action);
  useEffect(() => {
    if (Platform.OS === 'ios' && announcement) AccessibilityInfo.announceForAccessibilityWithOptions(announcement, { queue: true });
  }, [announcement]);
  return (
    <Animated.View
      entering={reducedMotion ? undefined : (top ? FadeInUp : FadeInDown).duration(200)}
      exiting={reducedMotion ? undefined : (top ? FadeOutUp : FadeOutDown).duration(200)}
      style={[
        styles.toast,
        top ? { top: offset ?? insets.top + 8 } : styles.bottom,
        action ? styles.withAction : null,
        stacked ? styles.stacked : null,
        { backgroundColor: colors.background },
      ]}
      accessibilityLiveRegion={announced ? 'none' : 'polite'}
      accessibilityRole="alert"
    >
      <Text style={[styles.message, stacked && styles.stackedMessage, { color: colors.text }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {message}
      </Text>
      {action ? (
        <Pressable onPress={action.onPress} accessibilityRole="button" accessibilityLabel={action.accessibilityLabel} style={styles.action}>
          <Text style={[styles.actionLabel, { color: colors.action }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {action.label}
          </Text>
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
  stacked: { flexDirection: 'column', alignItems: 'flex-end', gap: 0 },
  message: { flexShrink: 1, fontSize: 15, fontWeight: '600', paddingVertical: 8 },
  stackedMessage: { alignSelf: 'stretch', marginRight: 10 },
  action: { minWidth: 44, minHeight: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  actionLabel: { fontSize: 15, fontWeight: '700' },
});
