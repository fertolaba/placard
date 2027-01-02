import { memo } from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { PressableScale } from '../PressableScale';

/** Un botón secundario a todo el ancho, solo con borde. */
export const BotonSuave = memo(function BotonSuave({ texto, onTocar }: { texto: string; onTocar: () => void }) {
  const { tokens, transition } = useOutfitsTheme();
  return (
    <PressableScale onPress={onTocar} accessibilityRole="button" style={[styles.boton, { borderColor: tokens.line }]}>
      <Animated.Text style={[styles.texto, { color: tokens.text }, transition]} numberOfLines={1} maxFontSizeMultiplier={1.6}>
        {texto}
      </Animated.Text>
    </PressableScale>
  );
});

const styles = StyleSheet.create({
  boton: {
    minHeight: 46,
    marginHorizontal: 20,
    marginTop: 14,
    paddingHorizontal: 16,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  texto: { fontSize: 15, fontWeight: '600' },
});
