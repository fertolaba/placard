import { Pressable, Text, View } from 'react-native';
import { makeStyles } from '../../theme/makeStyles';

interface Props {
  esTuVersion: boolean;
  armando: boolean; // se cerró "Elegir fotos" antes de que terminara: la ficha se actualiza sola
  onElegir: (() => void) | null; // null = no se ofrece
  oculto: boolean;
}

/** El título de la sección. El botón aparece cuando se sabe que se puede elegir y no cambia el alto: nada se corre. */
export function TituloDeLooks({ esTuVersion, armando, onElegir, oculto }: Props) {
  const styles = useStyles();
  return (
    <View style={[styles.renglon, oculto && styles.oculto]}>
      <View style={styles.izquierda}>
        <Text style={styles.titulo} accessibilityRole="header">
          Looks
        </Text>
        {esTuVersion ? (
          <View style={styles.etiqueta}>
            <Text style={styles.etiquetaTexto} maxFontSizeMultiplier={MAX_ESCALA}>
              Tu versión
            </Text>
          </View>
        ) : null}
      </View>
      {onElegir ? (
        <Pressable
          onPress={onElegir}
          disabled={armando}
          accessibilityRole="button"
          accessibilityLabel={armando ? 'Armando tu versión' : 'Elegir fotos'}
          accessibilityHint={armando ? undefined : 'Abre las fotos para armar tu versión de su estilo'}
          accessibilityState={{ disabled: armando, busy: armando }}
          style={({ pressed }) => [styles.boton, pressed && styles.pressed]}
        >
          <Text style={[styles.botonTexto, armando && styles.espera]} maxFontSizeMultiplier={MAX_ESCALA}>
            {armando ? 'Armando…' : 'Elegir fotos'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Con letra más grande, el título y el botón no entrarían juntos en un iPhone chico. */
const MAX_ESCALA = 1.4;

const useStyles = makeStyles((colors) => ({
  renglon: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 22, marginBottom: 10 },
  oculto: { opacity: 0 },
  // Con letra grande la etiqueta baja de renglón.
  izquierda: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4 },
  titulo: { fontSize: 20, fontWeight: '700', color: colors.text },
  etiqueta: { backgroundColor: colors.primaryFill, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2 },
  etiquetaTexto: { fontSize: 12, fontWeight: '600', color: colors.link },
  // Los márgenes negativos le descuentan al renglón lo que el toque mide de más.
  boton: { minHeight: 44, marginVertical: -11, marginRight: -8, paddingHorizontal: 8, justifyContent: 'center' },
  botonTexto: { fontSize: 15, fontWeight: '600', color: colors.link },
  espera: { color: colors.textMuted },
  pressed: { opacity: 0.7 },
}));
