import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { PressableScale } from '../PressableScale';

export interface BotonCandadoProps {
  fila: string; // "arriba", "abajo", "calzado": para VoiceOver
  fija: boolean;
  onPress: () => void;
}

const ZONA_TACTIL = 44;
const CIRCULO = 30;

/** Candado chico de una fila del lienzo: abierto casi no se nota; con la fila fijada es un círculo terracota. */
export function BotonCandado({ fila, fija, onPress }: BotonCandadoProps) {
  const { tokens } = useOutfitsTheme();
  const prenda = fila === 'calzado' ? 'el calzado' : `la prenda de ${fila}`;
  return (
    // PressableScale ya se queda quieto con "reducir movimiento".
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${fija ? 'Soltar' : 'Fijar'} ${prenda}`}
      accessibilityState={{ selected: fija }}
      style={styles.zona}
    >
      <View style={[styles.circulo, fija && { backgroundColor: tokens.primary }]}>
        <Ionicons
          name={fija ? 'lock-closed' : 'lock-open-outline'}
          size={fija ? 15 : 18}
          color={fija ? tokens.onPrimary : tokens.lienzoSub}
        />
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  zona: { width: ZONA_TACTIL, height: ZONA_TACTIL, alignItems: 'center', justifyContent: 'center' },
  circulo: { width: CIRCULO, height: CIRCULO, borderRadius: CIRCULO / 2, alignItems: 'center', justifyContent: 'center' },
});
