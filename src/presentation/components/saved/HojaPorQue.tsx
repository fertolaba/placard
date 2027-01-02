import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Garment, GarmentCategory } from '../../../domain/entities/Garment';
import { paletteDots } from '../../../domain/services/outfitPalette';
import { nombreDePrenda } from '../../garmentForm/nombreDePrenda';
import { avisoDelGuardado, savedOutfitDetail, type SavedOutfitView } from '../../outfits/savedOutfitView';
import { useTapaAvisos } from '../../state/avisosDeTodaLaApp';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { DiccionarioDeWada, wadaDelLook } from '../DiccionarioDeWada';

/** Una prenda vieja puede no tener subtipo: se nombra por su lugar, para no decir "la prenda y la prenda". */
const SIN_SUBTIPO: Record<GarmentCategory, string> = {
  arriba: 'la prenda de arriba',
  top: 'el top',
  abajo: 'la prenda de abajo',
  pollera: 'la pollera',
  calzado: 'el calzado',
  accesorio: 'el accesorio',
};
const enFrase = ({ subtipo, category }: Garment) => (subtipo ? nombreDePrenda(subtipo).conLa : SIN_SUBTIPO[category]);

interface Props {
  view: SavedOutfitView;
  visible: boolean;
  onCerrar: () => void;
}

/** "Por qué combina": una frase, hasta tres renglones y el diccionario de Wada. El que no tiene datos no aparece. */
export function HojaPorQue({ view, visible, onCerrar }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  useTapaAvisos(visible);

  const detalle = savedOutfitDetail(view);
  const { garments, description, explanation, sharedStyle, lookFormality } = detalle;
  const incompleto = view.propio && !view.variant.complete; // ahí la frase dice qué hacer, y no hay una regla para nombrar
  const aviso = view.variant.complete ? avisoDelGuardado(view) : null;
  const wada = wadaDelLook(detalle, aviso !== null && view.rating?.palette.discard);
  const estilo = [sharedStyle, lookFormality].filter(Boolean).join(' · ');
  const eco = explanation.echoes[0];

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reducedMotion ? 'none' : 'slide'}
      statusBarTranslucent
      onRequestClose={onCerrar}
      aria-label="Por qué combina"
    >
      <View style={styles.root}>
        {/* Tocar afuera cierra. No es un botón: el lector de pantalla ya tiene la X. */}
        <Pressable style={[StyleSheet.absoluteFill, styles.fondo]} onPress={onCerrar} accessible={false} />
        <View style={[styles.hoja, { paddingBottom: Math.max(insets.bottom, 16) }]} accessibilityViewIsModal onAccessibilityEscape={onCerrar}>
          <View style={styles.encabezado}>
            <Text style={styles.titulo} accessibilityRole="header" maxFontSizeMultiplier={1.6}>
              Por qué combina
            </Text>
            <Pressable onPress={onCerrar} accessibilityRole="button" accessibilityLabel="Cerrar" style={styles.zonaDeCerrar}>
              <View style={styles.cerrar}>
                <Ionicons name="close" size={20} color={colors.textMuted} />
              </View>
            </Pressable>
          </View>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.cuerpo} alwaysBounceVertical={false}>
            <Text style={styles.frase}>{description}</Text>
            {aviso ? (
              <View style={styles.aviso}>
                <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
                <Text style={styles.avisoTexto}>{aviso}</Text>
              </View>
            ) : null}
            <Renglon nombre="Colores">
              {incompleto ? null : <Text style={styles.dato}>{explanation.ruleName}</Text>}
              <View style={styles.puntos}>
                {paletteDots(garments).map((color, i) => (
                  <View key={`${color.hex}-${i}`} style={[styles.punto, { backgroundColor: color.hex }]} />
                ))}
              </View>
            </Renglon>
            {wada ? <DiccionarioDeWada wada={wada} style={styles.wada} /> : null}
            {estilo ? (
              <Renglon nombre="Estilo">
                <Text style={styles.dato}>{estilo}</Text>
              </Renglon>
            ) : null}
            {eco ? (
              <Renglon nombre="Se repite">
                <Text style={styles.dato}>{`${eco.color.name}, en ${enFrase(eco.from)} y ${enFrase(eco.to)}`}</Text>
              </Renglon>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Renglon({ nombre, children }: { nombre: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.renglon} accessible>
      <Text style={styles.nombre}>{nombre}</Text>
      <View style={styles.datos}>{children}</View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, justifyContent: 'flex-end' },
  fondo: { backgroundColor: 'rgba(0,0,0,0.4)' },
  hoja: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '85%',
    alignSelf: 'center',
    backgroundColor: colors.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 12,
    paddingHorizontal: 20,
  },
  encabezado: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  titulo: { flex: 1, fontSize: 22, fontWeight: '700', color: colors.text },
  zonaDeCerrar: { width: 44, height: 44, marginRight: -6, alignItems: 'center', justifyContent: 'center' },
  cerrar: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.fillMuted, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  cuerpo: { paddingTop: 4, paddingBottom: 12 },
  frase: { fontSize: 17, lineHeight: 23, color: colors.text, marginBottom: 10 },
  aviso: { flexDirection: 'row', gap: 8, padding: 12, borderRadius: 12, backgroundColor: colors.fillMuted, marginBottom: 6 },
  avisoTexto: { flex: 1, fontSize: 15, lineHeight: 20, color: colors.danger },
  renglon: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    minHeight: 44,
    paddingVertical: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  wada: { paddingTop: 11, paddingBottom: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  nombre: { width: '26%', fontSize: 15, lineHeight: 21, color: colors.textMuted },
  datos: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 6 },
  dato: { flexShrink: 1, fontSize: 15, lineHeight: 21, fontWeight: '600', color: colors.text },
  puntos: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  punto: { width: 16, height: 16, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.swatchBorder },
}));
