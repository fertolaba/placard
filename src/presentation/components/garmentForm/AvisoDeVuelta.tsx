import { Pressable, Text, View } from 'react-native';
import { AVISO_DE_VUELTA } from '../../garmentForm/orientacionDeLaFoto';
import type { GarmentFormController } from '../../garmentForm/useGarmentForm';
import { makeStyles } from '../../theme/makeStyles';

/** Debajo de la foto, cuando la app espejó sola un calzado. VoiceOver lo lee desde useFormAnnouncements. */
export function AvisoDeVuelta({ form, disabled }: { form: GarmentFormController; disabled: boolean }) {
  const styles = useStyles();
  if (!form.state.foto.seDioVueltaSola) return null;
  return (
    <View style={styles.fila}>
      <Text style={styles.texto} accessibilityLiveRegion="polite" maxFontSizeMultiplier={2}>
        {AVISO_DE_VUELTA}
      </Text>
      <Pressable
        onPress={() => form.dispatch({ type: 'deshacerVuelta' })}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityHint="Deja la foto como estaba"
        accessibilityState={{ disabled }}
        style={({ pressed }) => [styles.boton, pressed && styles.apretado]}
      >
        <Text style={styles.deshacer} maxFontSizeMultiplier={2}>
          Deshacer
        </Text>
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  fila: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  texto: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  boton: { minHeight: 44, paddingHorizontal: 4, justifyContent: 'center' },
  deshacer: { fontSize: 14, fontWeight: '600', color: colors.link },
  apretado: { opacity: 0.6 },
}));
