import { memo, useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import type { SavedFilter } from '../../outfits/savedOutfitView';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { FILTER_GAP, FILTER_PADDING, filterOffset, filterRow, MAX_ROW_WIDTH } from './filterRow';

// Arranca rápido y frena suave sin pasarse del destino (antes era un spring sub-amortiguado que rebotaba).
const GROW_TIMING = { duration: 250, easing: Easing.out(Easing.cubic) };
const SELECTED_SHADOW = '0px 8px 18px rgba(200,67,43,0.35)';
const SHADOW_ROOM = 12;

const FILTERS: { value: SavedFilter; label: string; icon: string }[] = [
  { value: 'todos', label: 'Todos', icon: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z' },
  { value: 'tuyos', label: 'Tuyos', icon: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3' },
  { value: 'color', label: 'Por color', icon: 'M9 4a5 5 0 1 0 0 10a5 5 0 1 0 0-10zM15 10a5 5 0 1 0 0 10a5 5 0 1 0 0-10z' },
  { value: 'estilo', label: 'Por estilo', icon: 'M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z' },
];

/** De izquierda a derecha, como se ven: es también el orden al deslizar. */
export const ORDEN_DE_FILTROS: readonly SavedFilter[] = FILTERS.map(({ value }) => value);

interface BlockProps {
  value: SavedFilter;
  label: string;
  icon: string;
  count: number | null;
  selected: boolean;
  onSelect: (value: SavedFilter) => void;
}

const FilterBlock = memo(function FilterBlock({ value, label, icon, count, selected, onSelect }: BlockProps) {
  const { tokens, reducedMotion } = useOutfitsTheme();
  const progress = useSharedValue(selected ? 1 : 0);

  useEffect(() => {
    const target = selected ? 1 : 0;
    progress.set(reducedMotion ? target : withTiming(target, GROW_TIMING));
  }, [selected, reducedMotion, progress]);

  const growStyle = useAnimatedStyle(() => ({
    flex: 1 + 0.5 * progress.get(),
    transform: [{ scale: 1 + 0.05 * progress.get() }],
  }));

  const colorTransition = reducedMotion
    ? { transitionDuration: 0 }
    : { transitionProperty: ['backgroundColor', 'borderColor', 'color'], transitionDuration: 300 };
  const foreground = selected ? tokens.onPrimary : tokens.text;

  return (
    <Animated.View style={[selected ? styles.onTop : null, growStyle]}>
      <Pressable
        onPress={() => onSelect(value)}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={count === null ? label : `${label}: ${count} ${count === 1 ? 'outfit' : 'outfits'}`}
      >
        <Animated.View
          style={[
            styles.block,
            selected
              ? { backgroundColor: tokens.primary, borderColor: tokens.primary, boxShadow: SELECTED_SHADOW }
              : { backgroundColor: tokens.card, borderColor: tokens.cardBorder },
            colorTransition,
          ]}
        >
          <View style={styles.topRow}>
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Path d={icon} fill="none" stroke={foreground} strokeWidth={2} strokeLinejoin="round" />
            </Svg>
            <Animated.View
              style={[styles.bubble, { backgroundColor: selected ? 'rgba(255,255,255,0.25)' : tokens.soft }, colorTransition]}
            >
              <Animated.Text style={[styles.count, { color: foreground }, colorTransition]} maxFontSizeMultiplier={1.2}>
                {count}
              </Animated.Text>
            </Animated.View>
          </View>
          <Animated.Text
            style={[styles.label, { color: foreground }, colorTransition]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            maxFontSizeMultiplier={1.2}
          >
            {label}
          </Animated.Text>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
});

interface Props {
  value: SavedFilter;
  counts: Record<SavedFilter, number> | null; // null = todavía no se sabe: el globito queda en su lugar, vacío
  onChange: (value: SavedFilter) => void;
}

export const SavedFilters = memo(function SavedFilters({ value, counts, onChange }: Props) {
  const { reducedMotion } = useOutfitsTheme();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const scrollRef = useRef<ScrollViewInstance>(null);

  const { rowWidth, blockWidth } = filterRow(windowWidth, fontScale, FILTERS.length);
  const viewport = Math.min(windowWidth, MAX_ROW_WIDTH);
  // El elegido queda a la vista entero, con un pedazo del de al lado, para que se note que hay más. Con cada cambio, aunque al anterior
  // le tocara el mismo lugar: la fila se pudo haber corrido a mano.
  useEffect(() => {
    const offset = filterOffset(ORDEN_DE_FILTROS.indexOf(value), blockWidth, rowWidth, viewport);
    scrollRef.current?.scrollTo({ x: offset, animated: !reducedMotion });
  }, [value, blockWidth, rowWidth, viewport, reducedMotion]);

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      scrollEnabled={rowWidth > viewport}
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
    >
      <View style={[styles.row, { width: rowWidth }]}>
        {FILTERS.map((filter) => (
          <FilterBlock key={filter.value} {...filter} count={counts && counts[filter.value]} selected={value === filter.value} onSelect={onChange} />
        ))}
      </View>
    </ScrollView>
  );
});

const styles = StyleSheet.create({
  // El margen negativo deja lugar para la sombra del elegido, que si no se cortaría, sin correr lo que sigue.
  scroll: { flexGrow: 0, marginBottom: -SHADOW_ROOM },
  row: { flexDirection: 'row', gap: FILTER_GAP, paddingHorizontal: FILTER_PADDING, paddingTop: 4, paddingBottom: 16 + SHADOW_ROOM },
  onTop: { zIndex: 1 },
  block: { height: 64, borderRadius: 20, borderWidth: 1, paddingHorizontal: 12, justifyContent: 'center', gap: 2 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bubble: { minWidth: 24, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  count: { fontSize: 13, fontWeight: '700' },
  label: { fontSize: 15, fontWeight: '700' },
});
