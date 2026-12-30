import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';
import { TODAVIA_NO_HAY_LOOKS } from '../../referentes/mensajes';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { LOOK_RADIUS, SUMAR_SIZE } from './medidas';

interface Props {
  nombre: string;
  sola?: boolean; // no hay ninguna foto: va a todo el ancho y lo explica
  falla: boolean; // no se pudieron leer las fotos propias
  onSumar: () => void;
  onReintentar: () => void;
  onPinterest: () => void;
}

const MAX_ESCALA = 1.5; // con letra más grande no entraría al lado de las fotos

/** Cierra el carrusel de looks, chica y opcional: sumar fotos propias o buscar ideas en Pinterest. */
export function SumarFotoCard({ nombre, sola = false, falla, onSumar, onReintentar, onPinterest }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const mensaje = falla ? 'No pudimos cargar tus fotos.' : sola ? `${TODAVIA_NO_HAY_LOOKS}. Sumá los que te gusten` : null;
  const accion = falla ? 'Reintentar' : 'Sumar foto';
  const maxEscala = sola ? undefined : MAX_ESCALA;
  return (
    <View style={!sola && styles.enCarrusel}>
      <Pressable
        onPress={falla ? onReintentar : onSumar}
        accessibilityRole="button"
        accessibilityLabel={mensaje ? `${accion}. ${mensaje}` : accion}
        accessibilityHint={falla ? undefined : `Abre la galería para sumar fotos a los looks de ${nombre}`}
        style={({ pressed }) => [styles.sumar, !sola && styles.sumarEnCarrusel, pressed && styles.pressed]}
      >
        <Ionicons name={falla ? 'refresh' : 'add'} size={28} color={colors.link} />
        <Text style={styles.accion} maxFontSizeMultiplier={maxEscala}>
          {accion}
        </Text>
        {mensaje ? (
          <Text style={styles.mensaje} maxFontSizeMultiplier={maxEscala}>
            {mensaje}
          </Text>
        ) : null}
      </Pressable>
      <Pressable
        onPress={onPinterest}
        accessibilityRole="link"
        accessibilityLabel={`Buscar looks de ${nombre} en Pinterest`}
        style={({ pressed }) => [styles.pinterest, pressed && styles.pressed]}
      >
        <Ionicons name="logo-pinterest" size={16} color={colors.link} />
        <Text style={styles.pinterestTexto} maxFontSizeMultiplier={maxEscala}>
          Buscar en Pinterest
        </Text>
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  enCarrusel: { width: SUMAR_SIZE },
  sumar: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: 16,
    borderRadius: LOOK_RADIUS,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.line,
  },
  sumarEnCarrusel: { minHeight: SUMAR_SIZE, padding: 10 },
  accion: { fontSize: 15, fontWeight: '600', color: colors.text, textAlign: 'center' },
  mensaje: { fontSize: 14, lineHeight: 19, color: colors.textMuted, textAlign: 'center' },
  pinterest: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, paddingVertical: 6 },
  pinterestTexto: { flexShrink: 1, fontSize: 13, fontWeight: '600', color: colors.link },
  pressed: { opacity: 0.7 },
}));
