import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { ON_PHOTO, PHOTO_SCRIM } from '../../../core/theme/palettes';

interface Props {
  icon: ComponentProps<typeof Ionicons>['name'];
  etiqueta: string; // para VoiceOver
  onPress: () => void;
}

/** Un botón redondo arriba de una foto, con su fondo para que se vea sobre cualquier color. */
export function BotonSobreFoto({ icon, etiqueta, onPress }: Props) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={etiqueta} style={({ pressed }) => [styles.boton, pressed && styles.pressed]}>
      <Ionicons name={icon} size={26} color={ON_PHOTO} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  boton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: PHOTO_SCRIM },
  pressed: { opacity: 0.7 },
});
