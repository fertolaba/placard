import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { avanceDe } from './textosDeCompletar';

const AVANCE_TRANSITION = { transitionProperty: ['width', 'backgroundColor'], transitionDuration: 350 };

/** Por cuál va: la barra y "3 de 12". No se anuncia sola: VoiceOver la lee al pararse encima. */
export function BarraDeAvance({ van, total }: { van: number; total: number }) {
  const { tokens, transition, reducedMotion } = useOutfitsTheme();
  const texto = avanceDe({ van, total });
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Avance"
      accessibilityValue={{ min: 0, max: total, now: van, text: texto }}
      style={styles.avance}
    >
      <Animated.View style={[styles.pista, { backgroundColor: tokens.soft }, transition]}>
        <Animated.View
          style={[
            styles.barra,
            { width: `${total > 0 ? (van / total) * 100 : 0}%`, backgroundColor: tokens.accent },
            reducedMotion ? null : AVANCE_TRANSITION,
          ]}
        />
      </Animated.View>
      <Animated.Text style={[styles.cuenta, { color: tokens.text }, transition]}>{texto}</Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avance: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pista: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  barra: { height: '100%', borderRadius: 4 },
  cuenta: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
