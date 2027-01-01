import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { LUGAR_DE_ACCESORIO, LUGARES_DE_ACCESORIO, type Garment, type LugarDeAccesorio } from '../../domain/entities/Garment';
import { useThemeColors, type ThemeColorMap } from '../theme/SeasonThemeProvider';
import { PressableScale } from './PressableScale';

export type LugarElegido = LugarDeAccesorio | 'todos';

const LABELS: Record<LugarElegido, string> = { todos: 'Todos', cabeza: 'Cabeza', lentes: 'Lentes', medias: 'Medias', bolso: 'Bolsos' };
const OPCIONES: readonly LugarElegido[] = ['todos', ...LUGARES_DE_ACCESORIO];
const LUGARES: Partial<Record<string, LugarDeAccesorio>> = LUGAR_DE_ACCESORIO;

/** Los accesorios de ese lugar. Uno sin subtipo no se sabe de dónde es: está solo en "Todos". */
export const delLugar = (accesorios: Garment[], lugar: LugarElegido): Garment[] =>
  lugar === 'todos' ? accesorios : accesorios.filter(({ subtipo }) => subtipo !== undefined && LUGARES[subtipo] === lugar);

const CHIP_COLORS: ThemeColorMap = { backgroundColor: 'categoryTrack' };
const CHIP_SELECTED_COLORS: ThemeColorMap = { backgroundColor: 'categorySelected' };
const LABEL_COLORS: ThemeColorMap = { color: 'categoryText' };
const LABEL_SELECTED_COLORS: ThemeColorMap = { color: 'categorySelectedText' };

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const chipColors = useThemeColors(selected ? CHIP_SELECTED_COLORS : CHIP_COLORS);
  const labelColors = useThemeColors(selected ? LABEL_SELECTED_COLORS : LABEL_COLORS);
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Accesorios: ${label}`}
      accessibilityState={{ selected }}
      hitSlop={{ top: 6, bottom: 6 }}
      style={styles.zona}
    >
      <Animated.View style={[styles.chip, chipColors]}>
        <Animated.Text style={[styles.label, selected && styles.labelSelected, labelColors]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.4}>
          {label}
        </Animated.Text>
      </Animated.View>
    </PressableScale>
  );
}

/** Debajo de las categorías, con "Accesorios" elegido: dónde va cada uno. Los cinco entran en un renglón. */
export function FiltroDeAccesorios({ value, onChange }: { value: LugarElegido; onChange: (value: LugarElegido) => void }) {
  return (
    <View style={styles.fila}>
      {OPCIONES.map((lugar) => (
        <Chip key={lugar} label={LABELS[lugar]} selected={lugar === value} onPress={() => onChange(lugar)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fila: { flexDirection: 'row', gap: 6, marginHorizontal: 20, marginTop: 8 },
  zona: { flex: 1 },
  chip: { height: 32, borderRadius: 16, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 13, fontWeight: '500' },
  labelSelected: { fontWeight: '600' },
});
