import { Ionicons } from '@expo/vector-icons';
import { Fragment, useRef } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View, type ViewInstance } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import type { GarmentDraft } from '../../garmentForm/garmentDraft';
import { rowValue, SHEET_IDS, type SheetId } from '../../garmentForm/garmentSummary';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { ValuePlaceholder } from './AnalyzingEffects';
import { CroppedQuestion } from './CroppedQuestion';

const ROWS: Record<SheetId, { label: string; icon: keyof typeof Ionicons.glyphMap; placeholder: number }> = {
  colores: { label: 'Colores', icon: 'color-palette-outline', placeholder: 120 },
  tipo: { label: 'Tipo', icon: 'shirt-outline', placeholder: 104 },
  clima: { label: 'Clima', icon: 'partly-sunny-outline', placeholder: 88 },
  estilo: { label: 'Estilo', icon: 'sparkles-outline', placeholder: 112 },
};
const APPEAR = FadeIn.duration(220);

interface Props {
  draft: GarmentDraft;
  loading: boolean;
  analyzed: boolean; // los valores llegaron de la foto: aparecen con un fundido
  disabled: boolean;
  onOpen: (id: SheetId) => void;
  onAnswerCropped: ((cropped: boolean) => void) | null; // null = no hay nada que preguntar
}

/** El resumen de la prenda: cada fila muestra un dato y abre su hoja. */
export function SummaryCard({ draft, loading, analyzed, disabled, onOpen, onAnswerCropped }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const typeRow = useRef<ViewInstance>(null);

  const answerCropped = (cropped: boolean) => {
    onAnswerCropped?.(cropped);
    // Los botones desaparecen al contestar: VoiceOver sigue en la fila, que dice el corte que quedó.
    if (Platform.OS !== 'web' && typeRow.current) AccessibilityInfo.sendAccessibilityEvent(typeRow.current, 'focus');
  };

  return (
    <View style={styles.card}>
      {SHEET_IDS.map((id, index) => {
        const { label, icon, placeholder } = ROWS[id];
        const value = rowValue(id, draft);
        const asking = id === 'tipo' && onAnswerCropped !== null;
        return (
          <Fragment key={id}>
            <Pressable
              ref={id === 'tipo' ? typeRow : undefined}
              onPress={() => onOpen(id)}
              disabled={loading || disabled}
              accessibilityRole="button"
              accessibilityLabel={loading ? `${label}: detectando` : `${label}: ${value ?? 'sin elegir'}`}
              accessibilityHint={loading ? undefined : 'Abre las opciones para cambiarlo'}
              style={({ pressed }) => [styles.row, asking && styles.rowAsking, index > 0 && styles.separator, pressed && styles.pressed]}
            >
              <Ionicons name={icon} size={20} color={colors.link} />
              <Text style={styles.label} maxFontSizeMultiplier={1.6}>
                {label}
              </Text>
              {loading ? (
                <View style={styles.value}>
                  <ValuePlaceholder width={placeholder} />
                </View>
              ) : (
                <Animated.View entering={analyzed && !reducedMotion ? APPEAR : undefined} style={styles.value}>
                  {id === 'colores' ? <Swatches draft={draft} /> : null}
                  <Text style={[styles.valueText, value === null && styles.choose]} numberOfLines={2} maxFontSizeMultiplier={1.6}>
                    {value ?? 'Elegir'}
                  </Text>
                </Animated.View>
              )}
              <Ionicons name="chevron-forward" size={18} color={colors.sub2} />
            </Pressable>
            {/* Hermana de la fila y no adentro: VoiceOver no encuentra un botón dentro de otro. */}
            {asking ? (
              <Animated.View entering={reducedMotion ? undefined : APPEAR}>
                <CroppedQuestion disabled={disabled} onAnswer={answerCropped} />
              </Animated.View>
            ) : null}
          </Fragment>
        );
      })}
    </View>
  );
}

function Swatches({ draft: { color, secondaryColors } }: { draft: GarmentDraft }) {
  const styles = useStyles();
  if (color === null) return null;
  return (
    <View style={styles.swatches}>
      {[color, ...secondaryColors].map((item, index) => (
        <View key={item.hex} style={[styles.swatch, index > 0 && styles.overlapped, { backgroundColor: item.hex }]} />
      ))}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { borderRadius: 20, borderWidth: 1, borderColor: colors.cardBorder, backgroundColor: colors.card, overflow: 'hidden' },
  // Un valor largo pasa a dos renglones sin que la fila crezca: 2 × 19 + 12 entran en 56.
  row: { minHeight: 56, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  // Con la pregunta abajo, la fila cede lo que le sobra y el texto no se mueve: las dos juntas miden 44 + 44.
  rowAsking: { minHeight: 44, paddingTop: 10, paddingBottom: 0 },
  separator: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  pressed: { backgroundColor: colors.primaryFill },
  label: { fontSize: 16, color: colors.textMuted },
  value: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8 },
  valueText: { flexShrink: 1, fontSize: 16, fontWeight: '600', color: colors.text, textAlign: 'right' },
  choose: { color: colors.link },
  swatches: { flexDirection: 'row' },
  // El borde del color de la tarjeta separa las muestras encimadas.
  swatch: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: colors.line },
  overlapped: { marginLeft: -7 },
}));
