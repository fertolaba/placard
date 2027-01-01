import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';

/** Los dos botones y su margen: lo que va al lado, sobre la foto, tiene que dejar este lugar. */
export const ANCHO_DE_LOS_BOTONES = 44 * 2 + 4;

interface Props {
  disabled: boolean;
  onEspejar: () => void;
  onGirar: () => void;
}

/** "Espejar" y "Girar", sobre la foto, abajo a la derecha. Se ve al instante y se aplica recién al guardar. */
export function BotonesDeFoto({ disabled, onEspejar, onGirar }: Props) {
  const styles = useStyles();
  return (
    <View style={styles.botones}>
      <Boton icon="swap-horizontal" etiqueta="Espejar" ayuda="Da vuelta la foto de izquierda a derecha" disabled={disabled} onPress={onEspejar} />
      <Boton icon="refresh" etiqueta="Girar" ayuda="Gira la foto 90 grados a la derecha" disabled={disabled} onPress={onGirar} />
    </View>
  );
}

interface BotonProps {
  icon: keyof typeof Ionicons.glyphMap;
  etiqueta: string;
  ayuda: string;
  disabled: boolean;
  onPress: () => void;
}

function Boton({ icon, etiqueta, ayuda, disabled, onPress }: BotonProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      accessibilityHint={ayuda}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.zona, disabled && styles.apagado, pressed && styles.apretado]}
    >
      <View style={styles.circulo}>
        <Ionicons name={icon} size={20} color={colors.link} />
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  botones: { position: 'absolute', right: 4, bottom: 4, flexDirection: 'row' },
  zona: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  // Con fondo y borde, como "Cambiar foto": se ve sobre una foto de cualquier color.
  circulo: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryFill,
    borderWidth: 1,
    borderColor: colors.line,
  },
  apagado: { opacity: 0.4 },
  apretado: { opacity: 0.6 },
}));
