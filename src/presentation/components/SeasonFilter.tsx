import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SEASONS, type SeasonSelection } from '../../domain/entities/Season';
import { SEASON_UI } from '../seasonUi';
import { useSeasonTheme, useThemeColors, type ThemeColorMap } from '../theme/SeasonThemeProvider';
import { PressableScale } from './PressableScale';

type IconName = keyof typeof Ionicons.glyphMap;

const OPTIONS: { value: SeasonSelection; label: string; icon: IconName }[] = [
  { value: 'todas', label: 'Todas', icon: 'apps-outline' },
  ...SEASONS.map((season) => ({ value: season, label: SEASON_UI[season].label, icon: SEASON_UI[season].icon })),
];

const BOUNCE_SCALE = 1.12;
const BOUNCE_UP_MS = 120;

const CIRCLE_COLORS: ThemeColorMap = { backgroundColor: 'seasonCircle', borderColor: 'seasonCircleBorder' };
const CIRCLE_ACTIVE_COLORS: ThemeColorMap = { backgroundColor: 'seasonActive', borderColor: 'seasonActive' };
const LABEL_COLORS: ThemeColorMap = { color: 'seasonLabel' };
const LABEL_ACTIVE_COLORS: ThemeColorMap = { color: 'activeText' };
const CHIP_LABEL_ACTIVE_COLORS: ThemeColorMap = { color: 'seasonActiveIcon' }; // va sobre el relleno activo

interface OptionProps {
  option: (typeof OPTIONS)[number];
  selected: boolean;
  onPress: () => void;
}

function SeasonOption({ option, selected, onPress }: OptionProps) {
  const { theme } = useSeasonTheme();
  const reducedMotion = useReducedMotion();
  const circleColors = useThemeColors(selected ? CIRCLE_ACTIVE_COLORS : CIRCLE_COLORS);
  const labelColors = useThemeColors(selected ? LABEL_ACTIVE_COLORS : LABEL_COLORS);
  const scale = useSharedValue(1);
  const bounceStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const mounted = useRef(false);

  // El círculo elegido rebota, salvo el que ya estaba elegido al abrir la pantalla.
  useEffect(() => {
    if (mounted.current && selected && !reducedMotion) {
      scale.set(withSequence(withTiming(BOUNCE_SCALE, { duration: BOUNCE_UP_MS }), withSpring(1)));
    }
    mounted.current = true;
  }, [selected, reducedMotion, scale]);

  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={option.value === 'todas' ? 'Mostrar todas las épocas' : `Filtrar por ${option.label}`}
      accessibilityState={{ selected }}
      style={styles.item}
    >
      <Animated.View style={[styles.circle, circleColors, bounceStyle]}>
        <Ionicons name={option.icon} size={26} color={selected ? theme.seasonActiveIcon : theme.seasonIcon} />
      </Animated.View>
      <Animated.Text style={[styles.label, selected && styles.labelSelected, labelColors]}>{option.label}</Animated.Text>
    </PressableScale>
  );
}

/** Versión chica (ícono + nombre en un chip) para la barra que aparece al subir. */
function SeasonChip({ option, selected, onPress }: OptionProps) {
  const { theme } = useSeasonTheme();
  const chipColors = useThemeColors(selected ? CIRCLE_ACTIVE_COLORS : CIRCLE_COLORS);
  const labelColors = useThemeColors(selected ? CHIP_LABEL_ACTIVE_COLORS : LABEL_COLORS);
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={option.value === 'todas' ? 'Mostrar todas las épocas' : `Filtrar por ${option.label}`}
      accessibilityState={{ selected }}
      hitSlop={{ top: 6, bottom: 6 }}
      style={[styles.chip, chipColors]}
    >
      <Ionicons name={option.icon} size={15} color={selected ? theme.seasonActiveIcon : theme.seasonIcon} />
      <Animated.Text style={[styles.chipLabel, selected && styles.labelSelected, labelColors]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
        {option.label}
      </Animated.Text>
    </PressableScale>
  );
}

interface Props {
  value: SeasonSelection;
  onChange: (value: SeasonSelection) => void;
  compact?: boolean; // chips en una sola fila, para la barra que aparece al subir
}

/** Fila de íconos para filtrar el placard por época del año. Tocar la que ya está elegida no hace nada ("Todas" la quita). */
export function SeasonFilter({ value, onChange, compact = false }: Props) {
  const Option = compact ? SeasonChip : SeasonOption;
  const options = OPTIONS.map((option) => {
    const selected = option.value === value;
    return (
      <Option
        key={option.value}
        option={option}
        selected={selected}
        onPress={() => {
          if (!selected) onChange(option.value);
        }}
      />
    );
  });
  if (!compact) return <View style={styles.row}>{options}</View>;
  // En pantallas angostas los chips siguen deslizando de costado, sin cortarse.
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipRow}>
      {options}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // box-none: entre los círculos el dedo llega a la grilla de atrás, así se puede scrollear desde el encabezado.
  row: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 20, paddingBottom: 14, pointerEvents: 'box-none' },
  item: { alignItems: 'center', gap: 6 },
  circle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 12, fontWeight: '500' },
  labelSelected: { fontWeight: '600' },
  chipScroll: { flexGrow: 0 },
  chipRow: { flexGrow: 1, gap: 6, paddingHorizontal: 20 },
  chip: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 15,
    borderWidth: 1,
  },
  chipLabel: { fontSize: 12, fontWeight: '500' },
});
