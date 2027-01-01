import { StyleSheet, Text, View } from 'react-native';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';

/** "La mejor", en la esquina de arriba a la izquierda. Se ubica sola: va al lado del lienzo, dentro de una misma View, después de él. */
export function EtiquetaLaMejor() {
  const { tokens } = useOutfitsTheme();
  return (
    <View style={[styles.etiqueta, { backgroundColor: tokens.primary }]} pointerEvents="none">
      <Text style={[styles.texto, { color: tokens.onPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>
        La mejor
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  etiqueta: { position: 'absolute', top: 14, left: 14, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  texto: { fontSize: 14, fontWeight: '700' },
});
