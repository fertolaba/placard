import { Ionicons } from '@expo/vector-icons';
import { useRef, type ComponentProps } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { PHOTO_VIEWER_BACKGROUND } from '../../../core/theme/palettes';
import { useTapaAvisos } from '../../state/avisosDeTodaLaApp';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';

export interface OpcionDeMenu {
  icon: ComponentProps<typeof Ionicons>['name'];
  texto: string;
  ayuda: string; // para VoiceOver
  rol?: 'link' | 'button';
  destructiva?: boolean;
  onPress: () => void;
}

interface Props {
  visible: boolean;
  arriba: number; // desde dónde baja: justo debajo de los tres puntos
  opciones: readonly OpcionDeMenu[];
  etiqueta?: string; // qué menú es, para el lector de pantalla
  onCerrar: () => void;
}

/** El menú de los tres puntos de una foto o de una prenda. Se cierra al elegir, al tocar afuera o con el gesto de escape de VoiceOver. */
export function MenuDeFoto({ visible, arriba, opciones, etiqueta = 'Opciones de la foto', onCerrar }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const elegida = useRef<OpcionDeMenu | null>(null);
  useTapaAvisos(visible);

  const hacerlo = () => {
    const opcion = elegida.current;
    elegida.current = null;
    opcion?.onPress();
  };
  const elegir = (opcion: OpcionDeMenu) => {
    elegida.current = opcion;
    onCerrar();
    // En iPhone se espera a que el menú termine de irse: mientras tanto no se puede abrir el navegador ni una pregunta.
    if (Platform.OS !== 'ios') hacerlo();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reducedMotion ? 'none' : 'fade'}
      statusBarTranslucent
      onRequestClose={onCerrar}
      onDismiss={Platform.OS === 'ios' ? hacerlo : undefined}
      aria-label={etiqueta}
    >
      <View style={[StyleSheet.absoluteFill, styles.velo]} />
      <Pressable style={StyleSheet.absoluteFill} onPress={onCerrar} accessibilityRole="button" accessibilityLabel="Cerrar el menú" />
      <View style={[styles.menu, { marginTop: arriba }]} onAccessibilityEscape={onCerrar}>
        {opciones.map((opcion, indice) => (
          <Pressable
            key={opcion.texto}
            onPress={() => elegir(opcion)}
            accessibilityRole={opcion.rol ?? 'button'}
            accessibilityHint={opcion.ayuda}
            style={({ pressed }) => [styles.opcion, indice > 0 && styles.separador, pressed && styles.pressed]}
          >
            <Ionicons name={opcion.icon} size={20} color={opcion.destructiva ? colors.danger : colors.link} />
            <Text style={[styles.texto, opcion.destructiva && styles.destructiva]} maxFontSizeMultiplier={2}>
              {opcion.texto}
            </Text>
          </Pressable>
        ))}
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => ({
  velo: { backgroundColor: PHOTO_VIEWER_BACKGROUND, opacity: 0.35 }, // oscuro en los dos modos
  menu: {
    alignSelf: 'flex-end',
    width: 300,
    maxWidth: '92%',
    marginRight: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    overflow: 'hidden',
    backgroundColor: colors.card,
  },
  opcion: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 16, paddingVertical: 12 },
  separador: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  texto: { flexShrink: 1, fontSize: 16, fontWeight: '600', color: colors.text },
  destructiva: { color: colors.danger },
  pressed: { backgroundColor: colors.primaryFill },
}));
