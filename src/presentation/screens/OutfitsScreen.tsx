import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CATEGORY_ZONE, type Garment } from '../../domain/entities/Garment';
import type { Outfit } from '../../domain/entities/Outfit';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import { STYLE_IDS, type StyleId } from '../../domain/entities/StyleReference';
import { lugarDeAccesorio } from '../../domain/services/accesoriosDelLook';
import { guardadoConEstasPrendas, propioConEstasPrendas } from '../../domain/services/outfitsPropios';
import { garmentsForReferente } from '../../domain/services/referenteFit';
import { sugerirAccesorios } from '../../domain/services/sugerirAccesorios';
import { OutfitExplanationModal } from '../components/OutfitExplanationModal';
import { OutfitDeck, type DeckDecision } from '../components/outfits/OutfitDeck';
import { StyleCarousel } from '../components/outfits/StyleCarousel';
import { StyleDetailCard } from '../components/outfits/StyleDetailCard';
import { StyleVariantsSection } from '../components/outfits/StyleVariantsSection';
import { PillSwitch } from '../components/profile/PillSwitch';
import { StateMessage } from '../components/StateMessage';
import { HeaderActions } from '../components/HeaderActions';
import { Toast } from '../components/Toast';
import { useAccesoriosEnOutfits } from '../hooks/useAccesoriosEnOutfits';
import { useGuardadosVivos } from '../hooks/useGuardadosVivos';
import { useReferente } from '../hooks/useReferente';
import { useOutfitSuggestions } from '../hooks/useOutfitSuggestions';
import { useStyleMatches } from '../hooks/useStyleMatches';
import { UNDO_MS, type DeckUndo } from '../outfits/deckFeedback';
import { ALREADY_SAVED_MESSAGE, SAVE_ERROR_MESSAGE, saveDeckDecision } from '../outfits/deckSave';
import { useOutfitsTheme } from '../outfits/outfitsTheme';
import { styleCoverage } from '../outfits/styleVariants';
import { deckFeedback } from '../state/deckFeedback';
import { toggleSavedOutfit } from '../state/savedOutfits';

const MAX_CONTENT_WIDTH = 480;
const DECK_SIZE = 30; // el estado vacío invita a sumar prendas: el mazo no se puede cortar mucho antes de agotar las ideas

const NOTICE_MS = 4000;
const SIN_ACCESORIOS: ReadonlyMap<string, readonly Garment[]> = new Map();

const saveHaptic = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined); // sin vibración, se guarda igual
};

export function OutfitsScreen() {
  const insets = useSafeAreaInsets();
  const { tokens, transition } = useOutfitsTheme();
  const { outfits, preferences, status, reload } = useOutfitSuggestions(DECK_SIZE);
  // `saved` son todos, para saber qué ya estaba guardado; el número del corazón es el de los que se ven en Guardados.
  // GetStyleMatches asigna una sola prenda por pieza; las variantes necesitan todas las del placard (`garments`).
  const { saved, total: savedCount, garments, status: garmentsStatus, reload: reloadGarments } = useGuardadosVivos();
  const savedIds = useMemo(() => new Set(saved.map((outfit) => outfit.id)), [saved]);
  const [explained, setExplained] = useState<Outfit | null>(null); // el look que muestra "Ver por qué"

  // Van aparte de las ideas: prenderlos o apagarlos no cambia `outfits`, así que el mazo sigue en la misma carta.
  const [mostrarAccesorios, setMostrarAccesorios] = useAccesoriosEnOutfits();
  const hayAccesorios = useMemo(() => garments.some((garment) => lugarDeAccesorio(garment) !== null), [garments]);
  const accesorios = useMemo(() => {
    if (!mostrarAccesorios || !hayAccesorios) return SIN_ACCESORIOS;
    // Se dibujan a los costados del calzado: una idea sin calzado no los muestra, así que tampoco los guarda ni los nombra.
    const conCalzado = outfits.filter((outfit) => outfit.garments.some(({ category }) => CATEGORY_ZONE[category] === 'pies'));
    const sugeridos = sugerirAccesorios(conCalzado.map((outfit) => outfit.garments), garments);
    return new Map(conCalzado.map((outfit, index) => [outfit.id, sugeridos[index]]));
  }, [outfits, garments, mostrarAccesorios, hayAccesorios]);

  // Si cambian las ideas (por ejemplo, una prenda nueva), el mazo arranca de cero y ya no hay descarte para deshacer.
  // Un swipe nunca vuelve a pedir las ideas: lo aprendido se nota en la próxima carga, no en lo que se está mirando.
  const [deckIndex, setDeckIndex] = useState(0);
  const [undo, setUndo] = useState<DeckUndo | null>(null); // el toast con "Deshacer" del último descarte
  const deckKey = outfits.map((outfit) => outfit.id).join('|');
  const [shownDeckKey, setShownDeckKey] = useState(deckKey);
  if (deckKey !== shownDeckKey) {
    setShownDeckKey(deckKey);
    setDeckIndex(0);
    setUndo(null);
  }

  // Los estilos van aparte de los outfits por color: cada parte carga (o falla) sin afectar a la otra.
  const { matches, status: stylesStatus, reload: reloadStyles } = useStyleMatches();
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


  // Los avisos comparten un solo lugar, arriba, y nunca se superponen: abajo taparían los botones del mazo.
  // - El de "Deshacer" (4 s) tiene prioridad: aparece cuando la carta descartada terminó de salir.
  // - El aviso de aprendizaje no es un toast aparte: con el tercer descarte de la sesión, el mismo toast de "Deshacer"
  //   dice "Vamos a mostrarte menos combinaciones así" (una sola vez por sesión).
  // - El `notice` (un error al guardar, o que la idea ya estaba guardada) espera a que se vaya el de "Deshacer" y
  //   después dura sus 4 s.
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice || undo) return; // en pausa mientras se ve el de "Deshacer"
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice, undo]);
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => {
      deckFeedback.expire(undo.eventId);
      setUndo(null);
    }, UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo]);
  const reportSave = useCallback((ok: boolean) => {
    if (!ok) setNotice(SAVE_ERROR_MESSAGE);
  }, []);

  // El descarte se registra al soltar la carta, pero su "Deshacer" se muestra recién cuando la carta terminó de salir
  // (onAdvance): así volver atrás nunca se cruza con el avance de esa misma carta.
  const pendingUndo = useRef<DeckUndo | null>(null);
  const decide = useCallback(
    (outfit: Outfit, decision: DeckDecision) => {
      // La vibración la pone el mazo (OutfitDeck). El swipe se registra en segundo plano y nunca lo frena.
      pendingUndo.current = deckFeedback.record(
        outfit,
        decision,
        outfits.findIndex((item) => item.id === outfit.id),
      );
      setUndo(null); // cualquier decisión nueva cierra el "Deshacer" anterior
      void saveDeckDecision(
        outfit,
        decision,
        (garmentIds) => guardadoConEstasPrendas(saved, garmentIds) !== null,
        toggleSavedOutfit,
        accesorios.get(outfit.id),
      ).then((result) => {
        if (result === 'failed') setNotice(SAVE_ERROR_MESSAGE);
        if (result === 'already') setNotice(ALREADY_SAVED_MESSAGE);
      });
    },
    [outfits, saved, accesorios],
  );
  const advance = useCallback(() => {
    setDeckIndex((index) => index + 1);
    const next = pendingUndo.current;
    pendingUndo.current = null;
    if (next) setUndo(next);
  }, []);
  // "Deshacer": la carta vuelve al centro del mazo (las cartas tienen key = id, así que se vuelve a montar) y el
  // evento se borra (o no se llega a escribir).
  const undoDislike = useCallback(() => {
    if (!undo) return;
    const restored = deckFeedback.undo(undo.eventId);
    setUndo(null);
    if (restored && restored.index >= 0) setDeckIndex(restored.index);
  }, [undo]);
  // "Volver a mirar" vuelve a pedir las ideas: ahí se nota lo aprendido en esta sesión.
  const restart = useCallback(() => {
    pendingUndo.current = null;
    setUndo(null);
    setDeckIndex(0);
    reload();
  }, [reload]);

  const toggleVariant = useCallback(
    (outfit: SavedOutfit) => {
      if (!savedIds.has(outfit.id)) {
        if (propioConEstasPrendas(saved, outfit.garmentIds)) return setNotice(ALREADY_SAVED_MESSAGE);
        saveHaptic();
      }
      void toggleSavedOutfit(outfit).then(reportSave);
    },
    [saved, savedIds, reportSave],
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
                <View style={styles.deckLabel}>
                  <Animated.Text style={[styles.accentLabel, { color: tokens.accent }, transition]}>Por color</Animated.Text>
                  <Animated.Text style={[styles.ideaCount, { color: tokens.sub }, transition]}>
                    Idea {ideaNumber} de {outfits.length}
                  </Animated.Text>
                </View>
                {/* Espera al placard: aparece con su número, sin mover lo que tiene a los costados. */}
                {savedCount === null ? null : (
                  <View
                    style={styles.saved}
                    accessible
                    accessibilityLabel={`${savedCount} ${savedCount === 1 ? 'outfit guardado' : 'outfits guardados'}`}
                  >
                    <Ionicons name="heart" size={14} color={tokens.primary} />
                    <Animated.Text style={[styles.savedCount, { color: tokens.primary }, transition]}>{savedCount}</Animated.Text>
                  </View>
                )}
                {hayAccesorios && mostrarAccesorios !== null ? (
                  <View style={styles.accesorios}>
                    {/* VoiceOver lo lee en el interruptor. */}
                    <Animated.Text
                      style={[styles.ideaCount, { color: tokens.sub }, transition]}
                      maxFontSizeMultiplier={1.3}
                      accessibilityElementsHidden
                      importantForAccessibility="no"
                    >
                      Accesorios
                    </Animated.Text>
                    <PillSwitch value={mostrarAccesorios} label="Accesorios en las ideas" onChange={setMostrarAccesorios} />
                  </View>
                ) : null}
              </View>
              <OutfitDeck
                outfits={outfits}
                accesorios={accesorios}
                index={deckIndex}
                savedCount={savedCount}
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
              {/* Esperan a lo aprendido: si no, las que empatan cambiarían de lugar mientras se miran. */}
              {preferences && (
                <StyleVariantsSection
                  key={currentStyle.reference.id}
                  coverage={currentStyle}
                  preferences={preferences}
                  savedIds={savedIds}
                  onToggleSave={toggleVariant}
                />
              )}
            </View>
          )}
        </ScrollView>
        {undo ? (
          <Toast
            key={undo.eventId}
            placement="top"
            message={undo.message}
            action={{ label: 'Deshacer', accessibilityLabel: 'Deshacer: volver a mostrar la idea descartada', onPress: undoDislike }}
          />
        ) : notice ? (
          <Toast key="notice" placement="top" message={notice} />
        ) : null}
      </Animated.View>
      <OutfitExplanationModal outfit={explained} accesorios={explained ? accesorios.get(explained.id) : undefined} onClose={() => setExplained(null)} />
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
  accesorios: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  divider: { height: 1, marginHorizontal: 20, marginTop: 28 },
  sectionHeader: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 6, gap: 4 },
  sectionTitle: { fontSize: 22, fontWeight: '700' },
  sectionSubtitle: { fontSize: 15 },
});
