import * as Haptics from 'expo-haptics';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, LayoutAnimation, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import { HeaderActions } from '../components/HeaderActions';
import { OutfitExplanationModal } from '../components/OutfitExplanationModal';
import { BotonArmar } from '../components/saved/BotonArmar';
import { SavedEmptyState } from '../components/saved/SavedEmptyState';
import { SavedFilters } from '../components/saved/SavedFilters';
import { SavedOutfitCard } from '../components/saved/SavedOutfitCard';
import { StateMessage } from '../components/StateMessage';
import { Toast } from '../components/Toast';
import { useAviso } from '../hooks/useAviso';
import { useGuardadosVivos } from '../hooks/useGuardadosVivos';
import { useOutfitsTheme } from '../outfits/outfitsTheme';
import {
  matchesSavedFilter,
  savedOutfitDetail,
  savedOutfitView,
  type SavedFilter,
  type SavedOutfitView,
} from '../outfits/savedOutfitView';
import { restoreSavedOutfit, toggleSavedOutfit } from '../state/savedOutfits';

const MAX_CONTENT_WIDTH = 480;
const SIDE_PADDING = 20;
const GAP = 12;
const UNDO_MS = 4000;
/** Lo que tarda en irse "Armá tu outfit", o en bajar la ventana: en el medio no se puede abrir una ventana ni cambiar de pantalla. */
const TRANSITION_MS = 350;
/** Si en este rato no aparece el outfit que se pidió ver, no está. */
const MISSING_MS = 2000;
const REFLOW = LayoutAnimation.create(200, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity);

const keyOf = (view: SavedOutfitView) => view.saved.id;

/** Si el título, "+ Armar" y el avatar entran en el mismo renglón (medido con la letra normal de iOS). */
const headerFits = (width: number, fontScale: number) => 230 * fontScale + 104 <= Math.min(width, MAX_CONTENT_WIDTH) - SIDE_PADDING * 2;

export function SavedOutfitsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const { tokens, transition, reducedMotion } = useOutfitsTheme();
  const { saved, vivos, total, wardrobe, status, reload } = useGuardadosVivos();
  const [filter, setFilter] = useState<SavedFilter>('todos');
  const [explained, setExplained] = useState<SavedOutfitView | null>(null);
  const { aviso, avisar } = useAviso();
  // Se borra enseguida y "Deshacer" lo repone en su lugar: así Outfits nunca muestra un corazón desactualizado.
  const [removed, setRemoved] = useState<{ outfit: SavedOutfit; siguientes: readonly string[] } | null>(null);

  useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(() => setRemoved(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [removed]);

  const views = useMemo(() => vivos.flatMap((item) => savedOutfitView(item, wardrobe) ?? []), [vivos, wardrobe]);

  const counts = useMemo(
    () =>
      total === null
        ? null
        : {
            todos: total,
            tuyos: views.filter((view) => matchesSavedFilter(view, 'tuyos')).length,
            color: views.filter((view) => matchesSavedFilter(view, 'color')).length,
            estilo: views.filter((view) => matchesSavedFilter(view, 'estilo')).length,
          },
    [views, total],
  );
  const visible = useMemo(() => views.filter((view) => matchesSavedFilter(view, filter)), [views, filter]);

  const animateReflow = useCallback(() => {
    if (!reducedMotion) LayoutAnimation.configureNext(REFLOW);
  }, [reducedMotion]);

  const remove = useCallback(
    (view: SavedOutfitView) => {
      animateReflow();
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      const index = saved.findIndex((item) => item.id === view.saved.id);
      setRemoved({ outfit: view.saved, siguientes: saved.slice(index + 1).map(({ id }) => id) });
      void toggleSavedOutfit(view.saved);
    },
    [saved, animateReflow],
  );

  const undo = useCallback(() => {
    if (!removed) return;
    animateReflow();
    // Delante del que le seguía, y no en el número que tenía: mientras tanto se pudieron haber borrado los que no tienen prendas.
    const index = saved.findIndex(({ id }) => removed.siguientes.includes(id));
    void restoreSavedOutfit(removed.outfit, index === -1 ? saved.length : index);
    setRemoved(null);
  }, [removed, saved, animateReflow]);

  const goToOutfits = useCallback(() => router.navigate('/outfits'), [router]);
  const goToArmar = useCallback(() => router.push('/armar-outfit'), [router]);
  const detail = useMemo(() => explained && savedOutfitDetail(explained), [explained]);
  const edit = useCallback(() => {
    if (!explained) return;
    const { id } = explained.saved;
    setExplained(null);
    setTimeout(() => router.push({ pathname: '/armar-outfit', params: { id } }), TRANSITION_MS);
  }, [explained, router]);

  // Al volver de "Armá tu outfit": `guardado` es el que se acaba de guardar, y `abrir`, uno que ya estaba.
  const listRef = useRef<FlatList<SavedOutfitView>>(null);
  const { guardado, abrir } = useLocalSearchParams<{ guardado?: string; abrir?: string }>();
  const requestedId = guardado ?? abrir;
  const requested = requestedId ? views.find((view) => view.saved.id === requestedId) : undefined;
  const focused = useIsFocused();
  const toReveal = useRef<string | null>(null); // el que hay que dejar a la vista cuando la lista lo tenga
  useEffect(() => {
    if (!requestedId || !focused) return; // en otra pestaña, la ventana se abriría encima
    const finish = () => {
      router.setParams({ guardado: undefined, abrir: undefined }); // así el mismo se puede volver a pedir más tarde
      if (!requested) return;
      if (!matchesSavedFilter(requested, filter)) setFilter('todos');
      toReveal.current = requested.saved.id;
      if (guardado) avisar('Guardamos tu outfit.');
      else setExplained(requested);
    };
    const timer = setTimeout(finish, !requested ? MISSING_MS : guardado ? 0 : TRANSITION_MS);
    return () => clearTimeout(timer);
  }, [requestedId, requested, guardado, focused, filter, avisar, router]);
  // Después de dibujar, y no antes: ir a una fila de una lista vacía (sin conexión, o con el filtro anterior) tira un error.
  useEffect(() => {
    if (toReveal.current === null || status !== 'ready') return;
    const index = visible.findIndex((view) => view.saved.id === toReveal.current);
    if (index < 0) return;
    toReveal.current = null;
    if (index < 2) listRef.current?.scrollToOffset({ offset: 0, animated: !reducedMotion });
    else listRef.current?.scrollToIndex({ index: Math.floor(index / 2), viewPosition: 0.5, animated: !reducedMotion });
  });

  const cardWidth = (Math.min(width, MAX_CONTENT_WIDTH) - SIDE_PADDING * 2 - GAP) / 2;
  const renderItem = useCallback(
    ({ item }: { item: SavedOutfitView }) => <SavedOutfitCard view={item} width={cardWidth} onRemove={remove} onOpen={setExplained} />,
    [cardWidth, remove],
  );

  const oneRow = headerFits(width, fontScale);
  const subtitle = (
    // Mientras no se sabe cuántos son, el renglón queda en blanco: el número aparece sin correr lo de abajo.
    <Animated.Text style={[styles.subtitle, { color: tokens.sub }, transition]} accessible={total !== null}>
      {total === null ? '\u00A0' : `${total} ${total === 1 ? 'outfit guardado' : 'outfits guardados'}`}
    </Animated.Text>
  );
  const header = (
    <View>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Animated.Text
            style={[styles.title, { color: tokens.text }, transition]}
            accessibilityRole="header"
            // En un iPhone chico entra justo: antes que partirse en dos renglones, se achica apenas.
            {...(oneRow ? { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.85 } : null)}
          >
            Guardados
          </Animated.Text>
          {oneRow ? subtitle : null}
        </View>
        {oneRow ? <BotonArmar onPress={goToArmar} /> : null}
        <HeaderActions />
      </View>
      {/* Con letra grande no entran los tres: "+ Armar" baja al renglón del subtítulo y el título queda entero. */}
      {oneRow ? null : (
        <View style={styles.secondRow}>
          <View style={styles.headerText}>{subtitle}</View>
          <BotonArmar onPress={goToArmar} />
        </View>
      )}
      <SavedFilters value={filter} counts={counts} onChange={setFilter} />
      {status === 'loading' && <ActivityIndicator style={styles.loader} color={tokens.accent} />}
      {status === 'error' && (
        <StateMessage
          title="No pudimos cargar tus guardados"
          detail="Revisá tu conexión a internet y probá de nuevo."
          actionLabel="Reintentar"
          onAction={reload}
        />
      )}
    </View>
  );

  return (
    <Animated.View style={[styles.root, { backgroundColor: tokens.body }, transition]}>
      <FlatList
        ref={listRef}
        onScrollToIndexFailed={({ index, averageItemLength }) =>
          listRef.current?.scrollToOffset({ offset: index * averageItemLength, animated: !reducedMotion })
        }
        data={status === 'ready' ? visible : []}
        keyExtractor={keyOf}
        renderItem={renderItem}
        numColumns={2}
        columnWrapperStyle={styles.column}
        ListHeaderComponent={header}
        ListEmptyComponent={
          status === 'ready' ? (
            <SavedEmptyState hasSaved={vivos.length > 0} own={filter === 'tuyos'} onGoToOutfits={goToOutfits} onArmar={goToArmar} />
          ) : undefined
        }
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: (removed ? 84 : 24) + 72 }]} // 72: lugar para el botón flotante
      />
      {removed ? (
        <Toast
          message="Outfit quitado"
          action={{ label: 'Deshacer', accessibilityLabel: 'Deshacer: volver a guardar el outfit', onPress: undo }}
        />
      ) : aviso ? (
        <Toast key={aviso.vez} message={aviso.texto} />
      ) : null}
      <OutfitExplanationModal outfit={detail} accesorios={explained?.accesorios} onClose={() => setExplained(null)} onEdit={explained?.propio ? edit : undefined} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: GAP },
  column: { gap: GAP, paddingHorizontal: SIDE_PADDING },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, paddingHorizontal: SIDE_PADDING, paddingBottom: 14 },
  secondRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: SIDE_PADDING, marginTop: -8, paddingBottom: 14 },
  headerText: { flex: 1 },
  title: { fontSize: 34, fontWeight: '700' },
  subtitle: { fontSize: 16 },
  loader: { marginTop: 40 },
});
