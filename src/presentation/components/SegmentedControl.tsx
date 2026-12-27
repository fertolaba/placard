import { Pressable, Text, View } from 'react-native';
import { makeStyles } from '../theme/makeStyles';

interface Option<T extends string> {
  value: T;
  label: string;
}

interface Props<T extends string> {
  options: readonly Option<T>[];
  value: T | null; // null = todavía no eligió
  onChange: (value: T) => void;
}

/** Control segmentado: el segmento elegido va en el color primario del tema. */
export function SegmentedControl<T extends string>({ options, value, onChange }: Props<T>) {
  const styles = useStyles();
  return (
    <View style={styles.track}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            aria-pressed={selected} // react-native-web no lee accessibilityState
            style={[styles.segment, selected && styles.segmentSelected]}
          >
            <Text style={[styles.label, selected && styles.labelSelected]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  track: { flexDirection: 'row', backgroundColor: colors.fillMuted, borderRadius: 10, padding: 2 },
  segment: { flex: 1, minHeight: 44, paddingHorizontal: 2, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segmentSelected: { backgroundColor: colors.primary, boxShadow: '0 1px 3px rgba(0,0,0,0.12)' },
  label: { fontSize: 13, color: colors.text },
  labelSelected: { fontWeight: '600', color: colors.onPrimary },
}));