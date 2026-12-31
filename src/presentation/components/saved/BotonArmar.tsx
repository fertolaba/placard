import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { PressableScale } from '../PressableScale';

/** "+ Armar", arriba a la derecha en Guardados: lleva a "Armá tu outfit". */
export const BotonArmar = memo(function BotonArmar({ onPress }: { onPress: () => void }) {
  const { tokens } = useOutfitsTheme();
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Armar un outfit"
      accessibilityHint="Combiná vos tus prendas"
      style={[styles.boton, { backgroundColor: tokens.soft }]}
    >
      <Ionicons name="add" size={20} color={tokens.accent} />
      <Text style={[styles.texto, { color: tokens.accent }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>
        Armar
      </Text>
    </PressableScale>
  );
});

const styles = StyleSheet.create({
  boton: { minHeight: 44, borderRadius: 22, paddingLeft: 8, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 2 },
  texto: { fontSize: 15, fontWeight: '700' },
});
