import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PHOTO_VIEWER_BACKGROUND } from '../../../core/theme/palettes';
import type { Combinacion } from '../../../domain/services/armarOutfit';
import { MAX_NOMBRE_DE_OUTFIT, nombreDeOutfit } from '../../../domain/services/outfitsPropios';
import { nombreMientrasSeEscribe } from '../../outfits/armado';
import { useTapaAvisos } from '../../state/avisosDeTodaLaApp';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { PrendaEnLienzo } from './PrendaEnLienzo';

const MAX_WIDTH = 480;
const LADO = 20;
/** Con el teclado abierto, en un iPhone chico tienen que entrar la vista, el campo y el botón. */
const ALTO_DE_LA_VISTA = 116;
const AIRE = 8;
const MAX_ESCALA = 1.6;

interface Props {
  visible: boolean;
  editando: boolean;
  combinacion: Combinacion;
  nombre: string;
  nombreDeLaApp: boolean; // la persona no lo tocó: al entrar al campo queda seleccionado, listo para reemplazarlo
  guardando: boolean;
  error: string | null;
  onNombre: (nombre: string) => void;
  onGuardar: () => void;
  onCerrar: () => void;
}

/** La hoja para guardar. No usa EditSheet: esa no se corre con el teclado y se cierra sola, y acá si falla tiene que quedar abierta. */
export function HojaDeGuardar({ visible, editando, combinacion, nombre, nombreDeLaApp, guardando, error, onNombre, onGuardar, onCerrar }: Props) {
  const styles = useStyles();
  const { scheme, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  useTapaAvisos(visible);
  const titulo = editando ? 'Guardar cambios' : 'Guardar outfit';

  const prendas = [combinacion.arriba, combinacion.abajo, ...(combinacion.calzado ? [combinacion.calzado] : [])];
  const adentro = Math.min(width, MAX_WIDTH) - LADO * 2 - AIRE * (prendas.length + 1);
  const cerrar = () => {
    if (!guardando) onCerrar();
  };

  return (
    <Modal visible={visible} transparent animationType={reducedMotion ? 'none' : 'slide'} statusBarTranslucent onRequestClose={cerrar} aria-label={titulo}>
      <KeyboardAvoidingView behavior="padding" style={styles.root}>
        {/* Tocar afuera cierra. No es un botón: el lector de pantalla ya tiene la X. */}
        <Pressable style={[StyleSheet.absoluteFill, styles.fondo]} onPress={cerrar} accessible={false} />
        <View
          style={[styles.hoja, { marginTop: insets.top + 24, paddingBottom: Math.max(insets.bottom, 16) }]}
          accessibilityViewIsModal
          onAccessibilityEscape={cerrar}
        >
          <View style={styles.encabezado}>
            <Text style={styles.titulo} accessibilityRole="header" maxFontSizeMultiplier={MAX_ESCALA}>
              {titulo}
            </Text>
            <Pressable onPress={cerrar} accessibilityRole="button" accessibilityLabel="Cerrar sin guardar" style={styles.zonaDeCerrar}>
              <View style={styles.cerrar}>
                <Ionicons name="close" size={20} color={colors.textMuted} />
              </View>
            </Pressable>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.cuerpo} keyboardShouldPersistTaps="handled" alwaysBounceVertical={false}>
            <View style={styles.lienzo} accessible accessibilityRole="image" accessibilityLabel={prendas.map(({ name }) => name).join(', ')}>
              {prendas.map((garment) => (
                <PrendaEnLienzo key={garment.id} garment={garment} ancho={Math.floor(adentro / prendas.length)} alto={ALTO_DE_LA_VISTA - AIRE * 2} />
              ))}
            </View>

            <View>
              <Text style={styles.etiqueta}>Nombre</Text>
              <TextInput
                value={nombre}
                onChangeText={(texto) => onNombre(nombreMientrasSeEscribe(texto))}
                editable={!guardando}
                selectTextOnFocus={nombreDeLaApp}
                clearButtonMode="while-editing"
                returnKeyType="done"
                placeholder="Ej: Para el sábado"
                placeholderTextColor={colors.textMuted}
                keyboardAppearance={scheme}
                selectionColor={colors.link}
                accessibilityLabel="Nombre"
                accessibilityHint={`Hasta ${MAX_NOMBRE_DE_OUTFIT} letras`}
                maxFontSizeMultiplier={MAX_ESCALA}
                style={styles.campo}
              />
            </View>

            <View style={styles.renglon}>
              <Ionicons name="sparkles-outline" size={16} color={colors.link} />
              <Text style={styles.promesa}>Te vamos a proponer más looks como este</Text>
            </View>
            {error ? (
              <Text style={styles.error} accessibilityRole="alert">
                {error}
              </Text>
            ) : null}
          </ScrollView>

          <Pressable
            onPress={onGuardar}
            disabled={guardando}
            accessibilityRole="button"
            accessibilityLabel={guardando ? 'Guardando' : undefined}
            accessibilityState={{ disabled: guardando, busy: guardando }}
            style={({ pressed }) => [styles.guardar, (pressed || guardando) && styles.apretado]}
          >
            {guardando ? (
              <ActivityIndicator color={colors.onPrimary} />
            ) : (
              <Text style={styles.guardarTexto} maxFontSizeMultiplier={MAX_ESCALA}>
                {error ? 'Reintentar' : 'Guardar'}
              </Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Si quedó en blanco, el nombre vuelve a seguir al título. */
export const estaEnBlanco = (nombre: string): boolean => nombreDeOutfit(nombre) === '';

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, justifyContent: 'flex-end' },
  fondo: { backgroundColor: PHOTO_VIEWER_BACKGROUND, opacity: 0.5 }, // oscuro en los dos modos
  hoja: {
    flexShrink: 1, // con el teclado abierto se achica, y el contenido se desliza
    width: '100%',
    maxWidth: MAX_WIDTH,
    alignSelf: 'center',
    backgroundColor: colors.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 12,
  },
  encabezado: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: LADO },
  titulo: { flex: 1, fontSize: 22, fontWeight: '700', color: colors.text },
  zonaDeCerrar: { width: 44, height: 44, marginRight: -6, alignItems: 'center', justifyContent: 'center' },
  cerrar: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.fillMuted, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  cuerpo: { paddingHorizontal: LADO, paddingTop: 6, paddingBottom: 14, gap: 12 },
  lienzo: {
    height: ALTO_DE_LA_VISTA,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lienzoLinea,
    backgroundColor: colors.lienzo, // liso: las fotos se funden con él
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    overflow: 'hidden',
  },
  etiqueta: { fontSize: 14, fontWeight: '600', color: colors.textMuted, marginBottom: 6 },
  campo: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 17,
    color: colors.text,
  },
  renglon: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  promesa: { flex: 1, fontSize: 14, lineHeight: 19, color: colors.textMuted },
  error: { fontSize: 15, lineHeight: 20, color: colors.danger },
  guardar: {
    minHeight: 50,
    marginHorizontal: LADO,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  apretado: { opacity: 0.7 },
  guardarTexto: { fontSize: 17, fontWeight: '600', color: colors.onPrimary },
}));
