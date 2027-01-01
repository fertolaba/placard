import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Garment } from '../../domain/entities/Garment';
import type { SeasonSelection } from '../../domain/entities/Season';
import { useAuth } from '../auth/AuthProvider';
import { AddGarmentCard } from '../components/AddGarmentCard';
import { CategoryFilter, categoryFilterOptions } from '../components/CategoryFilter';
import { delLugar, FiltroDeAccesorios, type LugarElegido } from '../components/FiltroDeAccesorios';
import { GarmentCard } from '../components/GarmentCard';
import { SeasonFilter } from '../components/SeasonFilter';
import { StateMessage } from '../components/StateMessage';
import { SwipeableContent } from '../components/SwipeableContent';
import { HeaderActions } from '../components/HeaderActions';
import { HeaderIconButton } from '../components/HeaderIconButton';
import { garmentsFilterKey, useGarments, type CategoryFilterValue } from '../hooks/useGarments';
import { useGridTransition } from '../hooks/useGridTransition';
import { useQuickReturnHeader } from '../hooks/useQuickReturnHeader';
import { SeasonScene } from '../scenes/SeasonScene';
import { SEASON_UI } from '../seasonUi';
import { useSeasonTheme, useThemeColors, type ThemeColorMap } from '../theme/SeasonThemeProvider';
import { BAR_BOTTOM_PAD } from '../utils/quickReturn';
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
const ENTRANCE_MS = 800; // lo que tarda en aparecer la primera tanda de tarjetas
const BAR_TOP_PAD = 8; // aire entre el área segura y los chips de la barra compacta
const SCROLL_TOLERANCE = 0.5; // pt: redondeos del scroll

// Hacia dónde hay que deslizar para pasar a la siguiente categoría (Todo → Arriba → … → Calzado).
// false = dedo hacia la IZQUIERDA (como pasar páginas). true = dedo hacia la DERECHA.
const SWIPE_RIGHT_GOES_NEXT = false;

// Elemento fijo al final de la grilla: la tarjeta para agregar prendas.
const ADD_ITEM = 'add' as const;
type GridItem = Garment | typeof ADD_ITEM;

const keyOf = (item: GridItem) => (item === ADD_ITEM ? ADD_ITEM : item.id);
const UNFILTERED_KEY = garmentsFilterKey('todo', 'todas');

const SCREEN_COLORS: ThemeColorMap = { backgroundColor: 'background' };
const TITLE_COLORS: ThemeColorMap = { color: 'text' };
const SUBTITLE_COLORS: ThemeColorMap = { color: 'headerMuted' };
const ADD_BUTTON_COLORS: ThemeColorMap = { backgroundColor: 'headerButtonBackground', borderColor: 'headerButtonBorder' };
const BAR_COLORS: ThemeColorMap = { backgroundColor: 'background', borderColor: 'tabBarBorder' };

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
  const [lugar, setLugar] = useState<LugarElegido>('todos'); // solo cuenta en Accesorios
  const { season, setSeason, theme } = useSeasonTheme();
  const live = useGarments(category, season);

  const screenColors = useThemeColors(SCREEN_COLORS);
  const titleColors = useThemeColors(TITLE_COLORS);
  const subtitleColors = useThemeColors(SUBTITLE_COLORS);
  const addButtonColors = useThemeColors(ADD_BUTTON_COLORS);
  const barColors = useThemeColors(BAR_COLORS);

  const reducedMotion = useReducedMotion();
  const entranceDone = useSharedValue(reducedMotion);

  // El scroll se lee en el hilo nativo: mueve la escena, el encabezado y la barra compacta sin renderizar esta pantalla.
  const quick = useQuickReturnHeader(insets.top, reducedMotion);
  const { scrollY, reset: resetHeader, headerHeight, gridStart, showBar, markProgrammaticScroll, currentScroll } = quick;

  const contentWidth = Math.min(width, MAX_CONTENT_WIDTH);
  const cardWidth = (contentWidth - SIDE_PADDING * 2 - GAP) / 2;

  // Al filtrar, mientras la grilla está invisible: si se estaba más abajo del inicio de la grilla, se vuelve a ese
  // inicio (la primera fila justo debajo de la barra compacta). Si se estaba más arriba, la vista no se mueve.
  const repositionAfterFilter = useCallback(() => {
    const y = currentScroll();
    if (y < gridStart - SCROLL_TOLERANCE) return;
    showBar();
    if (Math.abs(y - gridStart) <= SCROLL_TOLERANCE) return; // ya está en el inicio: solo el fundido
    markProgrammaticScroll(gridStart);
    listRef.current?.scrollToOffset({ offset: gridStart, animated: false });
  }, [currentScroll, gridStart, showBar, markProgrammaticScroll]);

  const filter = useMemo(() => ({ category, season }), [category, season]);
  const grid = useGridTransition(filter, garmentsFilterKey(category, season), live, reducedMotion, repositionAfterFilter);
  const { status } = grid.shown;
  const verAccesorios = grid.shown.filter.category === 'accesorio'; // los de la grilla que se ve
  const garments = useMemo(() => (verAccesorios ? delLugar(grid.shown.garments, lugar) : grid.shown.garments), [verAccesorios, grid.shown.garments, lugar]);
  const filtering = grid.shown.key !== UNFILTERED_KEY; // de la grilla que se ve, no del filtro que está entrando

  // Después del primer filtro la grilla deja lugar para llegar siempre a su inicio: con una lista más corta
  // el scroll no se acomoda solo (y el encabezado no salta).
  const [keepRoom, setKeepRoom] = useState(false);
  const [listHeight, setListHeight] = useState(0);
  const onListLayout = useCallback((event: LayoutChangeEvent) => setListHeight(event.nativeEvent.layout.height), []);

  const prepareFilterChange = () => {
    setKeepRoom(true);
    if (currentScroll() >= gridStart - SCROLL_TOLERANCE) showBar(); // desde la barra o deslizando en el medio de la lista
    grid.fadeOut();
  };
  const chooseCategory = (next: CategoryFilterValue) => {
    if (next === category) return; // tocar el filtro activo no hace nada
    prepareFilterChange();
    if (next === 'accesorio') setLugar('todos');
    setCategory(next);
  };
  const chooseLugar = (next: LugarElegido) => {
    setKeepRoom(true); // con una lista más corta, el encabezado no salta
    setLugar(next);
  };
  const chooseSeason = (next: SeasonSelection) => {
    if (next === season) return;
    prepareFilterChange();
    setSeason(next);
  };
  const clearFilters = () => {
    if (category === 'todo' && season === 'todas') return;
    prepareFilterChange();
    setCategory('todo');
    setSeason('todas');
  };
  const openAddGarment = useCallback(() => router.push('/add-garment'), [router]);
  const openGarment = useCallback((id: string) => router.push({ pathname: '/garment/[id]', params: { id } }), [router]);

  // Sin grilla (cargando o con error) se ve el encabezado completo: no llega ningún evento de scroll.
  useEffect(() => {
    if (status !== 'ready') resetHeader();
  }, [status, resetHeader]);

  // Solo la primera tanda entra animada: después, al filtrar o scrollear, las tarjetas aparecen directo.
  useEffect(() => {
    if (status !== 'ready') return;
    const timer = setTimeout(() => entranceDone.set(true), ENTRANCE_MS);
    return () => clearTimeout(timer);
  }, [status, entranceDone]);

  // Sin resultados con filtros, la grilla queda vacía y muestra el aviso. Sin filtros siempre está la tarjeta de agregar.
  const data = useMemo<GridItem[]>(
    () => (filtering && garments.length === 0 ? [] : [...garments, ADD_ITEM]),
    [filtering, garments],
  );
  const renderItem = useCallback(
    ({ item, index }: { item: GridItem; index: number }) =>
      item === ADD_ITEM ? (
        <AddGarmentCard width={cardWidth} index={index} entranceDone={entranceDone} first={garments.length === 0} onPress={openAddGarment} />
      ) : (
        <GarmentCard garment={item} width={cardWidth} index={index} entranceDone={entranceDone} onPress={openGarment} />
      ),
    [cardWidth, entranceDone, garments.length, openAddGarment, openGarment],
  );
  // La grilla arranca debajo del encabezado completo, con el mismo aire que antes.
  const gridStyle = useMemo(
    () => [
      styles.grid,
      { paddingTop: headerHeight + SIDE_PADDING },
      keepRoom && listHeight > 0 ? { minHeight: listHeight + gridStart } : null,
    ],
    [headerHeight, keepRoom, listHeight, gridStart],
  );

  const unidad = verAccesorios ? 'accesorio' : 'prenda';
  const count = `${garments.length} ${unidad}${garments.length === 1 ? '' : 's'}`;
  const emptyCloset = garments.length === 0 && !filtering;
  const shownSeason = grid.shown.filter.season;
  const subtitle =
    status !== 'ready'
      ? ' '
      : emptyCloset
        ? 'Cargá tus prendas y te armamos outfits'
        : shownSeason === 'todas'
          ? count
          : `${count} · ${SEASON_UI[shownSeason].label}`;

  return (
    <Animated.View style={[styles.container, screenColors]}>
      {/* Encabezado compacto: la escena sube lo mismo que los círculos, así el paisaje sigue asomando entre los dos. */}
      <SeasonScene width={contentWidth} scrollY={scrollY} offsetY={SEASONS_TOP - seasonsTop} />

      {/* La grilla ocupa toda la pantalla: el encabezado va encima y se desplaza junto con ella. */}
      <SwipeableContent onSwipe={(direction) => chooseCategory(neighbor(categoryOrder, category, direction, SWIPE_RIGHT_GOES_NEXT))}>
        <View style={{ paddingTop: headerHeight }}>
          {status === 'loading' && <ActivityIndicator color={theme.textMuted} style={styles.loader} />}
          {status === 'error' && (
            <StateMessage
              title="No pudimos cargar tus prendas"
              detail="Revisá tu conexión a internet y probá de nuevo."
              actionLabel="Reintentar"
              onAction={live.reload}
            />
          )}
        </View>
        {status === 'ready' && headerHeight > 0 && (
          <Animated.View style={[StyleSheet.absoluteFill, grid.style]}>
            <Animated.FlatList<GridItem>
              ref={listRef}
              onScroll={quick.onScroll}
              onLayout={onListLayout}
              scrollEventThrottle={16}
              scrollIndicatorInsets={{ top: insets.top }}
              style={styles.list}
              data={data}
              keyExtractor={keyOf}
              numColumns={2}
              columnWrapperStyle={styles.column}
              contentContainerStyle={gridStyle}
              renderItem={renderItem}
              ListEmptyComponent={
                <StateMessage
                  title={verAccesorios ? 'No hay accesorios con esos filtros' : 'No hay prendas con esos filtros'}
                  detail="Probá con otra época o categoría, o marcá más épocas en tus prendas."
                  actionLabel="Ver todo"
                  onAction={clearFilters}
                />
              }
            />
          </Animated.View>
        )}
      </SwipeableContent>

      {/* Encabezado completo. box-none: fuera de los botones y filtros el dedo llega a la grilla y la scrollea. */}
      <Animated.View
        style={[styles.headerOverlay, { paddingTop: Math.max(headerTop, insets.top) }, quick.headerStyle]}
        onLayout={quick.onHeaderLayout}
      >
        <View style={[styles.header, { minHeight: seasonsTop - headerTop }]}>
          <View style={styles.titleRow}>
            <Animated.Text style={[styles.title, titleColors]} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              Mi Pilchapp
            </Animated.Text>
            <View style={styles.headerButtons}>
              <HeaderIconButton
                icon="add"
                iconColor={theme.addButton}
                colorsStyle={addButtonColors}
                onPress={openAddGarment}
                accessibilityLabel="Agregar prenda"
                accessibilityHint="Abre la cámara o la galería para subir una prenda"
              />
              <HeaderActions />
            </View>
          </View>
          <Animated.Text style={[styles.subtitle, subtitleColors]}>{subtitle}</Animated.Text>
        </View>
        <SeasonFilter value={season} onChange={chooseSeason} />
        <CategoryFilter options={categoryOptions} value={category} onChange={chooseCategory} />
        {category === 'accesorio' ? <FiltroDeAccesorios value={lugar} onChange={chooseLugar} /> : null}
      </Animated.View>

      {/* Fondo detrás del reloj y la Dynamic Island cuando el encabezado ya se fue: las prendas no se mezclan con la hora. */}
      {insets.top > 0 && <Animated.View style={[styles.statusBackdrop, { height: insets.top }, screenColors, quick.backdropStyle]} />}

      {/* Barra compacta que aparece al subir: solo los filtros, con el mismo estado que el encabezado completo. */}
      <Animated.View
        style={[styles.bar, { paddingTop: insets.top + BAR_TOP_PAD }, barColors, quick.barStyle]}
        onLayout={quick.onBarLayout}
        accessibilityElementsHidden={!quick.barShown}
        importantForAccessibility={quick.barShown ? 'auto' : 'no-hide-descendants'}
      >
        <SeasonFilter value={season} onChange={chooseSeason} compact />
        <CategoryFilter options={categoryOptions} value={category} onChange={chooseCategory} />
        {category === 'accesorio' ? <FiltroDeAccesorios value={lugar} onChange={chooseLugar} /> : null}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  headerOverlay: { position: 'absolute', top: 0, left: 0, right: 0, pointerEvents: 'box-none' },
  header: { paddingHorizontal: SIDE_PADDING, pointerEvents: 'box-none' }, // minHeight: hasta los círculos de estación, según el alto
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, pointerEvents: 'box-none' },
  title: { flexShrink: 1, fontSize: 34, fontWeight: '700', pointerEvents: 'none' },
  headerButtons: { flexDirection: 'row', alignItems: 'center', gap: 10, pointerEvents: 'box-none' },
  subtitle: { fontSize: 15, pointerEvents: 'none' },
  statusBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, pointerEvents: 'none' },
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    gap: 8,
    paddingBottom: BAR_BOTTOM_PAD, // así, al fundirse, el segmentado de la barra coincide con el del encabezado completo
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  loader: { marginTop: 40 },
  list: { flex: 1 },
  column: { gap: GAP },
  grid: { gap: GAP, padding: SIDE_PADDING, paddingBottom: SIDE_PADDING + 72 }, // 72: lugar para el botón flotante
});
