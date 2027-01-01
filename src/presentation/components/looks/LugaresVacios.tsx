import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { usePulso } from '../../hooks/usePulso';
import type { LugarEnGrilla } from '../../referentes/grillaDeFotos';
import { makeStyles } from '../../theme/makeStyles';
import { LOOK_RADIUS } from './medidas';

interface Props {
  lugares: readonly LugarEnGrilla[];
  ancho: number;
  texto: string | null; // qué se está esperando: va sobre el primero, así al irse no corre nada
}

/** Donde van a ir las fotos que todavía no cargaron. */
export function LugaresVacios({ lugares, ancho, texto }: Props) {
  const styles = useStyles();
  const pulso = usePulso();
  const [primero] = lugares;
  return (
    <>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {lugares.map(({ izquierda, arriba, alto }, i) => (
          <Animated.View key={i} style={[styles.lugar, { left: izquierda, top: arriba, width: ancho, height: alto }, pulso]} />
        ))}
      </View>
      {texto && primero ? (
        <View style={[styles.espera, { left: primero.izquierda, top: primero.arriba, width: ancho, height: primero.alto }]}>
          {/* No pulsa: se tiene que poder leer. */}
          <Text style={styles.texto} maxFontSizeMultiplier={1.6} accessibilityLiveRegion="polite">
            {texto}
          </Text>
        </View>
      ) : null}
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  lugar: { position: 'absolute', borderRadius: LOOK_RADIUS, backgroundColor: colors.line },
  espera: { position: 'absolute', justifyContent: 'center', paddingHorizontal: 12 },
  texto: { fontSize: 15, fontWeight: '600', color: colors.text, textAlign: 'center' },
}));
