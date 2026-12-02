import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Garment } from '../../domain/entities/Garment';
import { useAuth } from '../auth/AuthProvider';
import { AddGarmentCard } from '../components/AddGarmentCard';
import { CategoryFilter, categoryFilterOptions } from '../components/CategoryFilter';
import { GarmentCard } from '../components/GarmentCard';
import { SeasonFilter } from '../components/SeasonFilter';
import { StateMessage } from '../components/StateMessage';
import { SwipeableContent } from '../components/SwipeableContent';
import { HeaderActions } from '../components/HeaderActions';
import { PressableScale } from '../components/PressableScale';
import { useGarments, type CategoryFilterValue } from '../hooks/useGarments';
import { SeasonScene } from '../scenes/SeasonScene';
import { SEASON_UI } from '../seasonUi';
import { useSeasonTheme, useThemeColors, type ThemeColorMap } from '../theme/SeasonThemeProvider';
import { neighbor } from '../utils/swipe';

const MAX_CONTENT_WIDTH = 480; // en la web se ve como un celular, no estirado
const SIDE_PADDING = 20;
const GAP = 12;
const HEADER_TOP = 56;
const SEASONS_TOP = 188; // la franja entre el contador y los círculos deja ver el paisaje de la escena
// En un iPhone chico (375×667) el encabezado se achica en proporción para que se vean más prendas.
const COMPACT_MAX_HEIGHT = 700;
const COMPACT_HEADER_TOP = 44;
const COMPACT_SEASONS_TOP = 150;
const ADD_BUTTON_SIZE = 44;
const ENTRANCE_MS = 800; // lo que tarda en aparecer la primera tanda de tarjetas

// Hacia dónde hay que deslizar para pasar a la siguiente categoría (Todo → Arriba → … → Calzado).
// false = dedo hacia la IZQUIERDA (como pasar páginas). true = dedo hacia la DERECHA.
const SWIPE_RIGHT_GOES_NEXT = false;

// Elemento fijo al final de la grilla: la tarjeta para agregar prendas.
const ADD_ITEM = 'add' as const;
type GridItem = Garment | typeof ADD_ITEM;

const keyOf = (item: GridItem) => (item === ADD_ITEM ? ADD_ITEM : item.id);

const SCREEN_COLORS: ThemeColorMap = { backgroundColor: 'background' };
const TITLE_COLORS: ThemeColorMap = { color: 'text' };
const SUBTITLE_COLORS: ThemeColorMap = { color: 'headerMuted' };
const ADD_BUTTON_COLORS: ThemeColorMap = { backgroundColor: 'headerButtonBackground', borderColor: 'headerButtonBorder' };

export function PlacardScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const compact = height < COMPACT_MAX_HEIGHT;
  const headerTop = compact ? COMPACT_HEADER_TOP : HEADER_TOP;
  const seasonsTop = compact ? COMPACT_SEASONS_TOP : SEASONS_TOP;
  const listRef = useRef<FlatList<GridItem>>(null);
  const sex = useAuth().user?.sex ?? null;
  const categoryOptions = categoryFilterOptions(sex);
  const categoryOrder = categoryOptions.map((option) => option.value);
  const [category, setCategory] = useState<CategoryFilterValue>('todo');
  const { season, setSeason, theme } = useSeasonTheme();
  const { garments, status, reload } = useGarments(category, season);

  const screenColors = useThemeColors(SCREEN_COLORS);
  const titleColors = useThemeColors(TITLE_COLORS);
  const subtitleColors = useThemeColors(SUBTITLE_COLORS);
  const addButtonColors = useThemeColors(ADD_BUTTON_COLORS);

  const reducedMotion = useReducedMotion();
  const entranceDone = useSharedValue(reducedMotion);

  // El scroll se lee en el hilo nativo: mueve la escena sin renderizar esta pantalla.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.set(event.contentOffset.y);
  });

  const contentWidth = Math.min(width, MAX_CONTENT_WIDTH);
  const cardWidth = (contentWidth - SIDE_PADDING * 2 - GAP) / 2;

  const filtering = category !== 'todo' || season !== 'todas';
  const clearFilters = () => {
    setCategory('todo');
    setSeason('todas');
  };
  const openAddGarment = useCallback(() => router.push('/add-garment'), [router]);
  const openGarment = useCallback((id: string) => router.push({ pathname: '/garment/[id]', params: { id } }), [router]);

  // Al cambiar de categoría o de clima, la lista vuelve al principio.
  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
    scrollY.set(0); // si la lista no está (sin resultados), no llega ningún evento de scroll
  }, [category, season, scrollY]);

  // Solo la primera tanda entra animada: después, al filtrar o scrollear, las tarjetas aparecen directo.
  useEffect(() => {
    if (status !== 'ready') return;
    const timer = setTimeout(() => entranceDone.set(true), ENTRANCE_MS);
    return () => clearTimeout(timer);
  }, [status, entranceDone]);

  const data = useMemo<GridItem[]>(() => [...garments, ADD_ITEM], [garments]);
  const renderItem = useCallback(
    ({ item, index }: { item: GridItem; index: number }) =>
      item === ADD_ITEM ? (
        <AddGarmentCard width={cardWidth} index={index} entranceDone={entranceDone} first={garments.length === 0} onPress={openAddGarment} />
      ) : (
        <GarmentCard garment={item} width={cardWidth} index={index} entranceDone={entranceDone} onPress={openGarment} />
      ),
    [cardWidth, entranceDone, garments.length, openAddGarment, openGarment],
  );

  const count = `${garments.length} ${garments.length === 1 ? 'prenda' : 'prendas'}`;
  const emptyCloset = garments.length === 0 && !filtering;
  const subtitle =
    status !== 'ready'
      ? ' '
      : emptyCloset
        ? 'Cargá tus prendas y te armamos outfits'
        : season === 'todas'
          ? count
          : `${count} · ${SEASON_UI[season].label}`;

  return (
    <Animated.View style={[styles.container, { paddingTop: Math.max(headerTop, insets.top) }, screenColors]}>
      {/* Encabezado compacto: la escena sube lo mismo que los círculos, así el paisaje sigue asomando entre los dos. */}
      <SeasonScene width={contentWidth} scrollY={scrollY} offsetY={SEASONS_TOP - seasonsTop} />
      <View style={[styles.header, { minHeight: seasonsTop - headerTop }]}>
        <View style={styles.titleRow}>
          <Animated.Text style={[styles.title, titleColors]} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            Mi Pilchapp
          </Animated.Text>
          <View style={styles.headerButtons}>
            <PressableScale
              onPress={openAddGarment}
              accessibilityRole="button"
              accessibilityLabel="Agregar prenda"
              accessibilityHint="Abre la cámara o la galería para subir una prenda"
              style={[styles.addButton, addButtonColors]}
            >
              <Ionicons name="add" size={26} color={theme.addButton} />
            </PressableScale>
            <HeaderActions />
          </View>
        </View>
        <Animated.Text style={[styles.subtitle, subtitleColors]}>{subtitle}</Animated.Text>
      </View>
      <SeasonFilter value={season} onChange={setSeason} />
      <CategoryFilter options={categoryOptions} value={category} onChange={setCategory} />

      <SwipeableContent
        index={categoryOrder.indexOf(category)}
        onSwipe={(direction) => setCategory((current) => neighbor(categoryOrder, current, direction, SWIPE_RIGHT_GOES_NEXT))}
      >
        {status === 'loading' && <ActivityIndicator color={theme.textMuted} style={styles.loader} />}
        {status === 'error' && (
          <StateMessage
            title="No pudimos cargar tus prendas"
            detail="Revisá tu conexión a internet y probá de nuevo."
            actionLabel="Reintentar"
            onAction={reload}
          />
        )}
        {status === 'ready' && garments.length === 0 && filtering && (
          <StateMessage
            title="No hay prendas con esos filtros"
            detail="Probá con otra época o categoría, o marcá más épocas en tus prendas."
            actionLabel="Ver todo"
            onAction={clearFilters}
          />
        )}
        {/* Sin filtros la grilla se muestra aunque esté vacía, para que siempre esté la tarjeta de agregar. */}
        {status === 'ready' && (garments.length > 0 || !filtering) && (
          <Animated.FlatList<GridItem>
            ref={listRef}
            onScroll={onScroll}
            scrollEventThrottle={16}
            data={data}
            keyExtractor={keyOf}
            numColumns={2}
            columnWrapperStyle={styles.column}
            contentContainerStyle={styles.grid}
            renderItem={renderItem}
          />
        )}
      </SwipeableContent>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  header: { paddingHorizontal: SIDE_PADDING }, // minHeight: hasta los círculos de estación, según el alto
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { flexShrink: 1, fontSize: 34, fontWeight: '700' },
  headerButtons: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  addButton: {
    width: ADD_BUTTON_SIZE,
    height: ADD_BUTTON_SIZE,
    borderRadius: ADD_BUTTON_SIZE / 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtitle: { fontSize: 15 },
  loader: { marginTop: 40 },
  column: { gap: GAP },
  grid: { gap: GAP, padding: SIDE_PADDING, paddingBottom: SIDE_PADDING + 72 }, // 72: lugar para el botón flotante
});
