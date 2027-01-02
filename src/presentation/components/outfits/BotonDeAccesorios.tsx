import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { PressableScale } from '../PressableScale';

interface Props {
  prendido: boolean;
  onCambiar: (prendido: boolean) => void;
}

/** Muestra u oculta los accesorios de las ideas. Prendido se nota en el fondo, el borde y el ícono, no solo en el color. */
export const BotonDeAccesorios = memo(function BotonDeAccesorios({ prendido, onCambiar }: Props) {
  const { tokens, transition } = useOutfitsTheme();
  const color = prendido ? tokens.accent : tokens.sub;
  return (
    <PressableScale
      onPress={() => onCambiar(!prendido)}
      hitSlop={4}
      accessibilityRole="switch"
      accessibilityLabel="Accesorios en las ideas"
      accessibilityState={{ checked: prendido }}
      style={[styles.boton, prendido ? { backgroundColor: tokens.soft, borderColor: tokens.accent } : { borderColor: tokens.line }]}
    >
      <Ionicons name={prendido ? 'glasses' : 'glasses-outline'} size={16} color={color} />
      <Animated.Text style={[styles.texto, { color }, transition]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
        Accesorios
      </Animated.Text>
    </PressableScale>
  );
});

const styles = StyleSheet.create({
  boton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1 },
  texto: { fontSize: 13, fontWeight: '600' },
});
