import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Outfit } from '../../domain/entities/Outfit';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import { STYLE_IDS, type StyleId } from '../../domain/entities/StyleReference';
import { garmentsForReferente } from '../../domain/services/referenteFit';
import { OutfitExplanationModal } from '../components/OutfitExplanationModal';
import { OutfitDeck, type DeckDecision } from '../components/outfits/OutfitDeck';
import { StyleCarousel } from '../components/outfits/StyleCarousel';
import { StyleDetailCard } from '../components/outfits/StyleDetailCard';
import { StyleVariantsSection } from '../components/outfits/StyleVariantsSection';
import { StateMessage } from '../components/StateMessage';
import { HeaderActions } from '../components/HeaderActions';
import { useGarments } from '../hooks/useGarments';
import { useReferente } from '../hooks/useReferente';
import { useOutfitSuggestions } from '../hooks/useOutfitSuggestions';
import { useStyleMatches } from '../hooks/useStyleMatches';
import { ALREADY_SAVED_MESSAGE, SAVE_ERROR_MESSAGE, saveDeckDecision } from '../outfits/deckSave';
import { useOutfitsTheme } from '../outfits/outfitsTheme';
import { styleCoverage } from '../outfits/styleVariants';
import { toggleSavedOutfit, useSavedOutfits } from '../state/savedOutfits';

const MAX_CONTENT_WIDTH = 480;
const DECK_SIZE = 30; // el estado vacío invita a sumar prendas: el mazo no se puede cortar mucho antes de agotar las ideas

const NOTICE_MS = 4000;

const saveHaptic = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined); // sin vibración, se guarda igual
};

export function OutfitsScreen() {
  const insets = useSafeAreaInsets();
  const { tokens, transition, reducedMotion } = useOutfitsTheme();
  const { outfits, status, reload } = useOutfitSuggestions(DECK_SIZE);
  const saved = useSavedOutfits();
  const savedIds = useMemo(() => new Set(saved.map((outfit) => outfit.id)), [saved]);
  const [explained, setExplained] = useState<Outfit | null>(null); // el look que muestra "Ver por qué"

  // Si cambian las ideas (por ejemplo, una prenda nueva), el mazo arranca de cero.
  const [deckIndex, setDeckIndex] = useState(0);
  const deckKey = outfits.map((outfit) => outfit.id).join('|');
  const [shownDeckKey, setShownDeckKey] = useState(deckKey);
  if (deckKey !== shownDeckKey) {
    setShownDeckKey(deckKey);
    setDeckIndex(0);
  }

  // Los estilos van aparte de los outfits por color: cada parte carga (o falla) sin afectar a la otra.
  const { matches, status: stylesStatus, reload: reloadStyles } = useStyleMatches();
  // GetStyleMatches asigna una sola prenda por pieza; las variantes necesitan todas las del placard.
  const { garments, status: garmentsStatus, reload: reloadGarments } = useGarments('todo');
  const [selectedStyleId, setSelectedStyleId] = useState<StyleId | null>(null);

  // Inspiración puede abrir esta pestaña con un estilo (y el referente que lo inspira): se selecciona y se baja hasta esa sección.
  const router = useRouter();
  const { estilo, referente: referenteParam } = useLocalSearchParams<{ estilo?: string; referente?: string }>();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const stylesY = useRef<number | null>(null);
  const pendingScroll = useRef(false);

  // "Armar un look inspirado": mientras siga elegido ese estilo, sus variantes usan solo prendas que van con el
  // referente (formalidad y estampado, ver referenteFit). Elegir otro estilo vuelve a usar todo el placard.
  const [inspiredBy, setInspiredBy] = useState<{ styleId: StyleId; referenteId: string } | null>(null);
  const requestedStyleId = STYLE_IDS.find((styleId) => styleId === estilo);
  if (requestedStyleId) {
    if (requestedStyleId !== selectedStyleId) setSelectedStyleId(requestedStyleId);
    const requested = referenteParam ? { styleId: requestedStyleId, referenteId: referenteParam } : null;
    if (requested?.styleId !== inspiredBy?.styleId || requested?.referenteId !== inspiredBy?.referenteId) setInspiredBy(requested);
  }
  const inspiredReferente = useReferente(inspiredBy?.referenteId ?? null);
  const selectStyle = useCallback(
    (styleId: StyleId) => {
      setSelectedStyleId(styleId);
      if (styleId !== inspiredBy?.styleId) setInspiredBy(null);
    },
    [inspiredBy],
  );

  const coverages = useMemo(
    () =>
      matches.map((match) =>
        styleCoverage(
          match.reference,
          inspiredReferente && match.reference.id === inspiredBy?.styleId ? garmentsForReferente(inspiredReferente, garments) : garments,
        ),
      ),
    [matches, garments, inspiredReferente, inspiredBy],
  );
  const currentStyle = coverages.find((coverage) => coverage.reference.id === selectedStyleId) ?? coverages[0];
  const sectionStatus = stylesStatus === 'error' || garmentsStatus === 'error' ? 'error' : stylesStatus === 'ready' && garmentsStatus === 'ready' ? 'ready' : 'loading';

  useEffect(() => {
    if (!requestedStyleId) return;
    if (stylesY.current === null) pendingScroll.current = true;
    else scrollRef.current?.scrollTo({ y: stylesY.current, animated: true });
    router.setParams({ estilo: undefined, referente: undefined }); // así el mismo estilo se puede volver a pedir más tarde
  }, [requestedStyleId, router]);


  // Aviso corto abajo: si una escritura falla (el error real queda en la consola) o si la idea ya estaba guardada.
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  const reportSave = useCallback((ok: boolean) => {
    if (!ok) setNotice(SAVE_ERROR_MESSAGE);
  }, []);

  const decide = useCallback(
    (outfit: Outfit, decision: DeckDecision) => {
      if (decision === 'save') saveHaptic();
      void saveDeckDecision(outfit, decision, (id) => savedIds.has(id), toggleSavedOutfit).then((result) => {
        if (result === 'failed') setNotice(SAVE_ERROR_MESSAGE);
        if (result === 'already') setNotice(ALREADY_SAVED_MESSAGE);
      });
    },
    [savedIds],
  );
  const advance = useCallback(() => setDeckIndex((index) => index + 1), []);
  const restart = useCallback(() => setDeckIndex(0), []);

  const toggleVariant = useCallback(
    (outfit: SavedOutfit) => {
      if (!savedIds.has(outfit.id)) saveHaptic();
      void toggleSavedOutfit(outfit).then(reportSave);
    },
    [savedIds, reportSave],
  );

  const ideaNumber = Math.min(deckIndex + 1, outfits.length);

  return (
    <GestureHandlerRootView style={styles.root}>
      <Animated.View style={[styles.root, { backgroundColor: tokens.body }, transition]}>
        <ScrollView ref={scrollRef} contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Animated.Text style={[styles.title, { color: tokens.text }, transition]} accessibilityRole="header">
                Outfits
              </Animated.Text>
              <Animated.Text style={[styles.subtitle, { color: tokens.sub }, transition]}>
                Ideas para combinar tu ropa
              </Animated.Text>
            </View>
            <HeaderActions />
          </View>

          {status === 'loading' && <ActivityIndicator style={styles.loader} color={tokens.accent} />}
          {status === 'error' && (
            <StateMessage
              title="No pudimos armar tus outfits"
              detail="Revisá tu conexión a internet y probá de nuevo."
              actionLabel="Reintentar"
              onAction={reload}
            />
          )}
          {status === 'ready' && outfits.length === 0 && (
            <StateMessage
              title="Todavía no hay combinaciones"
              detail="Necesitás al menos una prenda de arriba y una de abajo que combinen."
              actionLabel="Cargá más prendas"
              onAction={() => router.push('/add-garment')}
            />
          )}
          {status === 'ready' && outfits.length > 0 && (
            <>
              <View style={styles.deckLabelRow}>
                <Animated.Text style={[styles.accentLabel, styles.deckLabel, { color: tokens.accent }, transition]}>
                  Por color
                </Animated.Text>
                <View
                  style={styles.saved}
                  accessible
                  accessibilityLabel={`${savedIds.size} ${savedIds.size === 1 ? 'outfit guardado' : 'outfits guardados'}`}
                >
                  <Ionicons name="heart" size={14} color={tokens.primary} />
                  <Animated.Text style={[styles.savedCount, { color: tokens.primary }, transition]}>{savedIds.size}</Animated.Text>
                </View>
                <Animated.Text style={[styles.ideaCount, { color: tokens.sub }, transition]}>
                  Idea {ideaNumber} de {outfits.length}
                </Animated.Text>
              </View>
              <OutfitDeck
                outfits={outfits}
                index={deckIndex}
                savedCount={savedIds.size}
                onDecide={decide}
                onAdvance={advance}
                onExplain={setExplained}
                onRestart={restart}
              />
            </>
          )}

          {sectionStatus === 'loading' && status !== 'loading' && <ActivityIndicator style={styles.loader} color={tokens.accent} />}
          {sectionStatus === 'error' && (
            <StateMessage
              title="No pudimos cargar los estilos"
              detail="Revisá tu conexión a internet y probá de nuevo."
              actionLabel="Reintentar"
              onAction={() => {
                reloadStyles();
                reloadGarments();
              }}
            />
          )}
          {sectionStatus === 'ready' && currentStyle && (
            <View
              onLayout={(event) => {
                stylesY.current = event.nativeEvent.layout.y;
                // Mientras cargan los outfits de arriba, esta sección todavía se va a mover.
                if (pendingScroll.current && status !== 'loading') {
                  pendingScroll.current = false;
                  scrollRef.current?.scrollTo({ y: stylesY.current, animated: true });
                }
              }}
            >
              <Animated.View style={[styles.divider, { backgroundColor: tokens.line }, transition]} />
              <View style={styles.sectionHeader}>
                <Animated.Text style={[styles.accentLabel, { color: tokens.accent }, transition]}>Por estilo</Animated.Text>
                <Animated.Text style={[styles.sectionTitle, { color: tokens.text }, transition]} accessibilityRole="header">
                  ¿Cómo querés vestirte hoy?
                </Animated.Text>
                <Animated.Text style={[styles.sectionSubtitle, { color: tokens.sub }, transition]}>
                  Elegí un estilo y mirá qué piezas ya tenés.
                </Animated.Text>
              </View>
              <StyleCarousel coverages={coverages} selectedId={currentStyle.reference.id} onSelect={selectStyle} />
              <StyleDetailCard coverage={currentStyle} />
              <StyleVariantsSection
                key={currentStyle.reference.id}
                coverage={currentStyle}
                savedIds={savedIds}
                onToggleSave={toggleVariant}
              />
            </View>
          )}
        </ScrollView>
        {notice ? (
          <Animated.View
            entering={reducedMotion ? undefined : FadeInDown.duration(200)}
            exiting={reducedMotion ? undefined : FadeOutDown.duration(200)}
            style={[styles.toast, { backgroundColor: tokens.text }]}
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
          >
            <Animated.Text style={[styles.toastText, { color: tokens.body }]}>{notice}</Animated.Text>
          </Animated.View>
        ) : null}
      </Animated.View>
      <OutfitExplanationModal outfit={explained} onClose={() => setExplained(null)} />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingBottom: 32 + 72, overflow: 'hidden' }, // 72: lugar para el botón flotante
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, paddingHorizontal: 20, paddingBottom: 14 },
  headerText: { flex: 1 },
  title: { fontSize: 34, fontWeight: '700' },
  subtitle: { fontSize: 16 },
  loader: { marginTop: 40 },
  deckLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20 },
  accentLabel: { fontSize: 15, fontWeight: '600' },
  deckLabel: { flex: 1 },
  saved: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  savedCount: { fontSize: 13, fontWeight: '700' },
  ideaCount: { fontSize: 13 },
  divider: { height: 1, marginHorizontal: 20, marginTop: 28 },
  sectionHeader: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 6, gap: 4 },
  sectionTitle: { fontSize: 22, fontWeight: '700' },
  sectionSubtitle: { fontSize: 15 },
  // Arriba del botón flotante día/noche, como el aviso de Guardados.
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 72,
    minHeight: 52,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    justifyContent: 'center',
    boxShadow: '0px 8px 20px rgba(0,0,0,0.25)',
  },
  toastText: { fontSize: 15, fontWeight: '600' },
});
