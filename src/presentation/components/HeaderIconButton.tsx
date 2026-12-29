import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { StyleSheet } from 'react-native';
import { PressableScale } from './PressableScale';

const SIZE = 44;

interface Props {
  icon: ComponentProps<typeof Ionicons>['name'];
  iconSize?: number;
  iconColor: string;
  colorsStyle: ComponentProps<typeof PressableScale>['style']; // fondo y borde: Pilchapp usa los de la estación, el resto los del tema
  onPress: () => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
}

/** Botón redondo del encabezado, a la izquierda del avatar: el "+" de Pilchapp y la lupa de Inspiración. */
export function HeaderIconButton({ icon, iconSize = 26, iconColor, colorsStyle, onPress, accessibilityLabel, accessibilityHint }: Props) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      style={[styles.button, colorsStyle]}
    >
      <Ionicons name={icon} size={iconSize} color={iconColor} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
