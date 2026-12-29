import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { LOOK_RADIUS } from './medidas';

const MAX_ESCALA = 2; // la tarjeta no crece con la letra

/** Lo que se ve en el lugar de una foto que no cargó. El toque lo maneja la tarjeta. */
export function FotoCaida({ mensaje }: { mensaje: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={[StyleSheet.absoluteFill, styles.falla]}>
      <Ionicons name="image-outline" size={36} color={colors.sub2} />
      <Text style={styles.mensaje} maxFontSizeMultiplier={MAX_ESCALA}>
        {mensaje}
      </Text>
      <Text style={styles.accion} maxFontSizeMultiplier={MAX_ESCALA}>
        Reintentar
      </Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  falla: { alignItems: 'center', justifyContent: 'center', gap: 4, padding: 16, borderRadius: LOOK_RADIUS, backgroundColor: colors.surface },
  mensaje: { fontSize: 13, color: colors.textMuted, textAlign: 'center' },
  accion: { fontSize: 14, fontWeight: '600', color: colors.link },
}));
