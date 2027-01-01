import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View, type ViewInstance } from 'react-native';
import {
  GARMENT_SUBTIPOS,
  MATERIAL_LABELS,
  MATERIALES,
  SUBTIPO_LABELS,
  type GarmentCategory,
  type Material,
  type Subtipo,
} from '../../../domain/entities/Garment';
import type { GarmentDraft } from '../../garmentForm/garmentDraft';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { CutPicker } from '../CutPicker';

/** Cómo se llama el subtipo en cada categoría: en una pollera es el largo. */
const SUBTIPO_TITLES: Record<GarmentCategory, string> = {
  arriba: 'Qué es',
  top: 'Qué es',
  abajo: 'Qué es',
  pollera: 'Largo',
  calzado: 'Calzado',
  accesorio: 'Qué es',
};

interface Props {
  draft: GarmentDraft;
  category: GarmentCategory; // la de `draft`, ya elegida
  onChange: (draft: GarmentDraft) => void;
}

/** Qué prenda es exactamente y de qué tela (un accesorio, no). Son hasta 19 opciones: se ve la elegida, y la lista se abre al tocarla, de a una. */
export function TypeDetailCard({ draft, category, onChange }: Props) {
  const styles = useStyles();
  const [open, setOpen] = useState<'subtipo' | 'material' | null>(null);
  const toggle = (field: 'subtipo' | 'material') => setOpen((current) => (current === field ? null : field));
  return (
    <View style={styles.card}>
      <OptionRow<Subtipo>
        title={SUBTIPO_TITLES[category]}
        options={GARMENT_SUBTIPOS[category]}
        labels={SUBTIPO_LABELS}
        value={draft.subtipo}
        open={open === 'subtipo'}
        onToggle={() => toggle('subtipo')}
        onChange={(subtipo) => onChange({ ...draft, subtipo })}
      />
      {category === 'accesorio' ? null : (
        <>
          <View style={styles.separator} />
          <OptionRow<Material>
            title="Tela"
            options={MATERIALES}
            labels={MATERIAL_LABELS}
            value={draft.material}
            open={open === 'material'}
            onToggle={() => toggle('material')}
            onChange={(material) => onChange({ ...draft, material })}
          />
        </>
      )}
    </View>
  );
}

interface RowProps<T extends string> {
  title: string;
  options: readonly T[];
  labels: Record<T, string>;
  value: T | undefined;
  open: boolean;
  onToggle: () => void;
  onChange: (value: T | undefined) => void;
}

function OptionRow<T extends string>({ title, options, labels, value, open, onToggle, onChange }: RowProps<T>) {
  const styles = useStyles();
  const { colors } = useTheme();
  const row = useRef<ViewInstance>(null);
  const shown = value === undefined ? null : labels[value];

  const choose = (next: T | undefined) => {
    onChange(next);
    if (next === undefined) return; // la quitó: puede querer elegir otra
    onToggle();
    // La opción tocada desaparece con la lista: VoiceOver sigue en la fila, que ya dice la elegida.
    if (Platform.OS !== 'web' && row.current) AccessibilityInfo.sendAccessibilityEvent(row.current, 'focus');
  };

  return (
    <View>
      <Pressable
        ref={row}
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${shown ?? 'sin elegir'}`}
        accessibilityHint={open ? 'Cierra las opciones' : 'Muestra las opciones'}
        aria-expanded={open}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        {/* Si no entran en un renglón, el valor pasa abajo del título. */}
        <View style={styles.texts}>
          <Text style={styles.title} maxFontSizeMultiplier={2}>
            {title}
          </Text>
          <Text style={[styles.value, shown === null && styles.choose]} maxFontSizeMultiplier={2}>
            {shown ?? 'Elegir'}
          </Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.sub2} />
      </Pressable>
      {open ? (
        <View style={styles.options} role="group" accessibilityLabel={title}>
          <CutPicker options={options} value={value} onChange={choose} labelFor={(option) => labels[option]} />
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { borderRadius: 16, borderWidth: 1, borderColor: colors.cardBorder, backgroundColor: colors.card, overflow: 'hidden' },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  row: { minHeight: 50, paddingVertical: 8, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  pressed: { backgroundColor: colors.primaryFill },
  texts: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12 },
  title: { fontSize: 16, color: colors.textMuted },
  value: { flexShrink: 1, fontSize: 16, fontWeight: '600', color: colors.text },
  choose: { color: colors.link },
  options: { paddingHorizontal: 14, paddingTop: 2, paddingBottom: 14 },
}));
