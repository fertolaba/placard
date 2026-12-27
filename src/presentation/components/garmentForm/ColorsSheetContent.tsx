import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MAX_SECONDARY_COLORS } from '../../../domain/entities/Garment';
import { allColors, frequentColors } from '../../garmentForm/colorOptions';
import { chooseMainColor, toggleSecondaryColor } from '../../garmentForm/garmentDraft';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { ColorPicker } from '../ColorPicker';
import type { SheetContentProps } from './GarmentSheet';
import { PhotoSuggestion, SheetSection } from './SheetSection';

export function ColorsSheetContent({ draft, saved, suggestion, onChange }: SheetContentProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [opened] = useState(draft.color); // el que tenía al abrir: sigue a mano aunque se pruebe otro
  const [showAll, setShowAll] = useState(false);
  const [adding, setAdding] = useState(false);
  const { color, secondaryColors } = draft;
  const full = secondaryColors.length >= MAX_SECONDARY_COLORS;
  const palette = allColors(saved.color, opened, color, ...saved.secondaryColors, ...secondaryColors);

  return (
    <>
      <SheetSection title="Principal">
        <View style={styles.main}>
          <View style={[styles.swatch, color ? { backgroundColor: color.hex } : styles.swatchEmpty]} />
          <View style={styles.mainText}>
            <Text style={styles.mainName}>{color?.name ?? 'Elegí un color'}</Text>
            <PhotoSuggestion suggestion={suggestion} onUse={() => suggestion && onChange(suggestion.draft)} />
          </View>
        </View>
        <ColorPicker
          options={showAll ? palette : frequentColors(color, opened)}
          selectedHexes={color ? [color.hex] : []}
          onSelect={(next) => onChange(chooseMainColor(draft, next))}
        />
        <Pressable
          onPress={() => setShowAll((current) => !current)}
          accessibilityRole="button"
          style={styles.link}
        >
          <Text style={styles.linkLabel}>{showAll ? 'Ver los más usados' : 'Ver todos los colores'}</Text>
        </Pressable>
      </SheetSection>

      <SheetSection title="Detalles" help={full ? `Hasta ${MAX_SECONDARY_COLORS} colores: quitá uno para cambiarlo.` : `Rayas, logos o suelas. Hasta ${MAX_SECONDARY_COLORS} colores.`}>
        <View style={styles.chips}>
          {secondaryColors.map((item) => (
            <Pressable
              key={item.hex}
              onPress={() => onChange(toggleSecondaryColor(draft, item))}
              accessibilityRole="button"
              accessibilityLabel={`Quitar ${item.name}`}
              style={styles.chip}
            >
              <View style={[styles.dot, { backgroundColor: item.hex }]} />
              <Text style={styles.chipLabel}>{item.name}</Text>
              <Ionicons name="close" size={16} color={colors.textMuted} />
            </Pressable>
          ))}
          {full ? null : (
            <Pressable
              onPress={() => setAdding((current) => !current)}
              accessibilityRole="button"
              accessibilityLabel={adding ? 'Cerrar la paleta de detalles' : 'Agregar un color de detalle'}
              style={[styles.chip, styles.add]}
            >
              <Text style={styles.linkLabel}>{adding ? 'Cerrar' : '+ Agregar'}</Text>
            </Pressable>
          )}
        </View>
        {adding && !full ? (
          <ColorPicker
            options={palette.filter((item) => item.hex !== color?.hex)}
            selectedHexes={secondaryColors.map((item) => item.hex)}
            onSelect={(next) => onChange(toggleSecondaryColor(draft, next))}
          />
        ) : null}
      </SheetSection>
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  main: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  swatch: { width: 64, height: 64, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.swatchBorder },
  swatchEmpty: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.sub2 },
  mainText: { flex: 1, justifyContent: 'center' },
  mainName: { fontSize: 18, fontWeight: '600', color: colors.text },
  link: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  linkLabel: { fontSize: 15, fontWeight: '600', color: colors.link },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.swatchBorder,
    backgroundColor: colors.surface,
  },
  add: { borderStyle: 'dashed', borderColor: colors.line },
  chipLabel: { fontSize: 15, color: colors.text },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.swatchBorder },
}));
