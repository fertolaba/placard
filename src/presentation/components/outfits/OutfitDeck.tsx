import { Ionicons } from '@expo/vector-icons';
import { useBottomTabBarHeight } from 'expo-router/js-tabs';
import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import {
  AccessibilityInfo,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
  type TextInstance,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import type { Garment } from '../../../domain/entities/Garment';
import type { Outfit } from '../../../domain/entities/Outfit';
import { conAccesorios } from '../../outfits/accesoriosEnFrase';
import { decisionHaptic, thresholdHaptic } from '../../outfits/deckHaptics';
import {
  EXIT_X,
  SWIPE_DISTANCE,
  coverOpacity,
  crossedOutward,
  dragFront,
  edgeOpacity,
  exitDuration,
  frontMove,
  indicatorOpacity,
  releaseDirection,
  returnVelocity,
  stackOf,
  thresholdZone,
  type Direction,
  type Side,
} from '../../outfits/deckPhysics';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { pausarFondos } from '../../state/fondosDeFotos';
import { PressableScale } from '../PressableScale';
import { CaraDeLaCarta } from './CaraDeLaCarta';
import { BORDES, lugarDelEncabezado, medidasDelMazo, PASO_DE_BORDE, type MedidasDelMazo } from './medidasDelMazo';

export type DeckDecision = 'save' | 'skip';

// Se dibujan dos cartas: la de arriba y la siguiente, tapada pero con sus fotos ya cargadas. Lo demás que asoma son bordes lisos.
const RENDERED_CARDS = 2;
const SCALE_STEP = 0.067; // cuánto más angosto es cada borde de atrás
const CARD_RADIUS = 30;
const PANTALLA_BAJA = 700; // un iPhone SE: los aires se achican para que la carta quede lo más grande posible
const MAIN_BUTTON = 68; // el corazón, el más alto de la fila de botones
const SIDE_BUTTON = 54;
const TAB_BAR_CLEARANCE = 8;
const ENCABEZADO_Y_FILA = 44 + 44; // el título de la pantalla y la fila "Por color", sin sus aires
const MAX_ROTATION = 18; // la rotación sigue a x también al salir: la carta se va con la inclinación que traía
const ROTATION_X = 310; // a esta distancia llega a MAX_ROTATION
// Umbral, velocidades y salida: ver outfits/deckPhysics (todo en unidades de la carta: ver MedidasDelMazo.gesto).
// Las de atrás suben y se agrandan a su lugar frenando suave, sin pasarse.
const ADVANCE = { duration: 280, easing: Easing.out(Easing.cubic) };
// Sale a la velocidad del dedo y frena fuera de la vista (la duración la calcula exitDuration para esta curva).
const EXIT_EASING = Easing.out(Easing.quad);
// Vuelta al centro sin pasarse: resorte críticamente amortiguado y, por las dudas, recortado en el destino.
const RETURN_SPRING = { duration: 320, dampingRatio: 1, overshootClamping: true };
// Carta restaurada con Deshacer: entra desde el costado por donde salió.
const ENTER = { duration: 360, easing: Easing.out(Easing.cubic) };
const EXIT_FALLBACK_MS = 250; // tope: si la salida se interrumpe, la carta avisa igual que se fue
const STUCK_MS = 600; // si después de avisar sigue montada arriba, vuelve a entrar (ver comeBack)
// Enseñar el gesto: un poco a cada lado, con una pausa para leer la etiqueta.
const ENSENAR_A = 40;
const ENSENAR_ESPERA_MS = 700;
const ENSENAR_PAUSA_MS = 200;

interface SlotHandle {
  fly: (direction: Direction) => void;
}

interface SlotProps {
  outfit: Outfit;
  accesorios: readonly Garment[]; // los que se ven en la carta: ninguno, uno o dos
  cardIndex: number; // lugar de la carta en el mazo completo (index + position)
  position: number; // 0 = la carta de arriba
  /**
   * Frente del mazo (compartido por todas las cartas): cada una se dibuja en el lugar `cardIndex − front`.
   * Lo mueve la carta de arriba al arrastrar y al decidir, y el mazo al cambiar el índice (avanzar, Deshacer).
   */
  front: SharedValue<number>;
  frontTarget: SharedValue<number>; // adónde va (o ya llegó) el frente
  enterFrom: 0 | Direction; // restaurada con Deshacer: entra desde ese costado
  reducedMotion: boolean;
  onDecide: (outfit: Outfit, decision: DeckDecision) => void;
  onGone: () => void;
  medidas: MedidasDelMazo;
  ensenar: boolean; // la carta se mueve sola a los costados para enseñar el gesto
  onEnsenado: () => void; // terminó, o la tocaron en el medio
  onExplain: (outfit: Outfit) => void;
  onLectorDecide: (direction: Direction) => void;
  tomarFoco: () => boolean; // si VoiceOver tiene que pasar a esta carta
  ref?: Ref<SlotHandle>;
}

const DeckSlot = memo(function DeckSlot({
  outfit,
  accesorios,
  cardIndex,
  position,
  front,
  frontTarget,
  enterFrom,
  reducedMotion,
  onDecide,
  onGone,
  medidas,
  ensenar,
  onEnsenado,
  onExplain,
  onLectorDecide,
  tomarFoco,
  ref,
}: SlotProps) {
  const { tokens } = useOutfitsTheme();
  const { ancho, alto, escala, gesto } = medidas;
  const radio = CARD_RADIUS * escala;
  // Restaurada con Deshacer: arranca afuera, del lado por donde se fue (con movimiento reducido, ya en el centro).
  const translateX = useSharedValue(reducedMotion ? 0 : enterFrom * EXIT_X);
  const startX = useSharedValue(0); // dónde estaba la carta al empezar el arrastre (puede agarrarse mientras vuelve)
  const leaving = useSharedValue(false);
  const zone = useSharedValue<Side>(0); // de qué lado del umbral está el dedo (con histéresis)
  // Mientras entra una carta restaurada no se muestra la indicación: no es una decisión.
  const indicate = useSharedValue(reducedMotion || enterFrom === 0);
  const ensenando = useSharedValue(false);
  const frenada = useSharedValue(false); // la tocaron mientras enseñaba el gesto: si no la arrastran, vuelve al centro
  const tocando = useSharedValue(false);
  const entered = useRef(false);
  const gone = useRef(false);
  const isTopNow = useRef(position === 0);
  const fallback = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (entered.current) return; // solo al montarse
    entered.current = true;
    if (enterFrom === 0 || reducedMotion) return;
    translateX.set(
      withTiming(0, ENTER, (finished) => {
        if (finished) indicate.set(true);
      }),
    );
  }, [enterFrom, reducedMotion, translateX, indicate]);

  const clearFallback = useCallback(() => {
    if (fallback.current) clearTimeout(fallback.current);
    fallback.current = null;
  }, []);
  useEffect(() => clearFallback, [clearFallback]);
  useEffect(() => () => pausarFondos(false), []); // por si se desmonta con el dedo apoyado

  // Si avisó que se fue y sigue montada arriba (la pantalla no avanzó, o un Deshacer llegó junto con el aviso),
  // vuelve a entrar desde donde salió en vez de quedar afuera "saliendo" para siempre.
  const comeBack = useCallback(() => {
    gone.current = false;
    scheduleOnUI(
      (reduced: boolean) => {
        'worklet';
        leaving.set(false);
        frontTarget.set(cardIndex);
        if (reduced) {
          translateX.set(0);
          front.set(cardIndex);
          return;
        }
        indicate.set(false);
        front.set(withTiming(cardIndex, ADVANCE));
        translateX.set(
          withTiming(0, ENTER, (finished) => {
            if (finished) indicate.set(true);
          }),
        );
      },
      reducedMotion,
    );
  }, [cardIndex, reducedMotion, leaving, frontTarget, front, translateX, indicate]);

  // Avisa una sola vez que la carta ya salió de la vista, y solo si sigue siendo la de arriba.
  const finish = useCallback(() => {
    if (gone.current || !isTopNow.current) return;
    gone.current = true;
    clearFallback();
    onGone();
    fallback.current = setTimeout(comeBack, STUCK_MS); // al desmontarse (lo normal) se cancela
  }, [onGone, clearFallback, comeBack]);
  const armFallback = useCallback(
    (exitMs: number) => {
      clearFallback();
      fallback.current = setTimeout(finish, exitMs + EXIT_FALLBACK_MS);
    },
    [finish, clearFallback],
  );

  // Deshacer mientras esta carta salía: ya no es la de arriba. Vuelve a su lugar en la pila (sin quedar "saliendo")
  // y no avisa que se fue; cuando vuelva a estar arriba se puede decidir de nuevo.
  useEffect(() => {
    isTopNow.current = position === 0;
    if (position === 0) return;
    clearFallback();
    gone.current = false;
    scheduleOnUI(
      (reduced: boolean) => {
        'worklet';
        if (!leaving.get()) return;
        leaving.set(false);
        translateX.set(reduced ? 0 : withSpring(0, RETURN_SPRING));
      },
      reducedMotion,
    );
  }, [position, reducedMotion, clearFallback, leaving, translateX]);

  useEffect(() => {
    if (!ensenar || position !== 0) return;
    const empezar = () => {
      'worklet';
      if (tocando.get() || leaving.get() || translateX.get() !== 0) return;
      ensenando.set(true);
      indicate.set(true);
      const ir = { duration: 320, easing: Easing.inOut(Easing.quad) };
      translateX.set(
        withSequence(
          withTiming(ENSENAR_A, ir),
          withDelay(ENSENAR_PAUSA_MS, withTiming(-ENSENAR_A, { ...ir, duration: 480 })),
          withDelay(
            ENSENAR_PAUSA_MS,
            withTiming(0, ir, (finished) => {
              if (!finished) return;
              ensenando.set(false);
              scheduleOnRN(onEnsenado);
            }),
          ),
        ),
      );
    };
    const timer = setTimeout(() => scheduleOnUI(empezar), ENSENAR_ESPERA_MS);
    return () => {
      clearTimeout(timer);
      // Se cambió de pestaña o se abrió algo encima: vuelve al centro, y queda para la próxima.
      scheduleOnUI(() => {
        'worklet';
        if (!ensenando.get()) return;
        ensenando.set(false);
        translateX.set(withTiming(0, ADVANCE));
      });
    };
  }, [ensenar, position, leaving, translateX, ensenando, tocando, indicate, onEnsenado]);

  const carta = useRef<ViewInstance>(null);
  useEffect(() => {
    if (position === 0 && tomarFoco() && carta.current) AccessibilityInfo.sendAccessibilityEvent(carta.current, 'focus');
  }, [position, tomarFoco]);

  const decide = useCallback(
    (direction: Direction) => onDecide(outfit, direction === 1 ? 'save' : 'skip'),
    [onDecide, outfit],
  );

  const leave = (direction: Direction, velocityX: number) => {
    'worklet';
    if (leaving.get()) return;
    leaving.set(true);
    ensenando.set(false);
    indicate.set(true);
    scheduleOnRN(decide, direction);
    // Las de atrás completan su lugar ya, sin esperar a que esta termine de salir.
    frontTarget.set(cardIndex + 1);
    if (reducedMotion) {
      front.set(cardIndex + 1);
      scheduleOnRN(finish);
      return;
    }
    front.set(withTiming(cardIndex + 1, ADVANCE));
    const duration = exitDuration(translateX.get(), direction, velocityX);
    scheduleOnRN(armFallback, duration);
    translateX.set(
      withTiming(direction * EXIT_X, { duration, easing: EXIT_EASING }, (finished) => {
        if (finished) scheduleOnRN(finish);
      }),
    );
  };

  const backToCenter = (velocityX: number) => {
    'worklet';
    if (reducedMotion) {
      translateX.set(0);
      front.set(cardIndex);
      return;
    }
    translateX.set(withSpring(0, { ...RETURN_SPRING, velocity: returnVelocity(translateX.get(), velocityX) }));
    front.set(withSpring(cardIndex, RETURN_SPRING));
  };

  // Botones X / corazón: salen sin velocidad del dedo (exitDuration usa la duración máxima).
  useImperativeHandle(ref, () => ({ fly: (direction) => scheduleOnUI(leave, direction, 0) }));

  const pan = usePanGesture({
    enabled: position === 0,
    // Solo toma el arrastre si es claramente horizontal: el scroll vertical de la pantalla sigue funcionando.
    activeOffsetX: [-12, 12],
    failOffsetY: [-12, 12],
    onBegin: () => {
      tocando.set(true);
      if (leaving.get() || !ensenando.get()) return;
      cancelAnimation(translateX);
      ensenando.set(false);
      frenada.set(true);
      scheduleOnRN(onEnsenado);
    },
    onActivate: () => {
      frenada.set(false);
      scheduleOnRN(pausarFondos, true);
      if (leaving.get()) return;
      cancelAnimation(translateX); // agarrada mientras volvía o entraba: sigue desde donde está
      startX.set(translateX.get());
      indicate.set(true);
      zone.set(thresholdZone(translateX.get(), 0)); // agarrarla ya del otro lado del umbral no vibra: no cruzó nada
    },
    onUpdate: (event) => {
      if (leaving.get()) return;
      const x = startX.get() + event.translationX / gesto;
      translateX.set(x);
      if (!reducedMotion) front.set(dragFront(cardIndex, x)); // la de atrás se acerca con el arrastre
      const previous = zone.get();
      const next = thresholdZone(x, previous);
      if (next === previous) return;
      zone.set(next);
      if (crossedOutward(previous, next)) scheduleOnRN(thresholdHaptic);
    },
    onDeactivate: (event) => {
      if (leaving.get()) return;
      const velocityX = event.velocityX / gesto;
      const direction = event.canceled ? 0 : releaseDirection(velocityX, thresholdZone(translateX.get(), zone.get()));
      if (direction === 0) backToCenter(velocityX);
      else leave(direction, velocityX);
    },
    onFinalize: () => {
      tocando.set(false);
      scheduleOnRN(pausarFondos, false);
      zone.set(0);
      if (frenada.get() && !leaving.get()) backToCenter(0);
      frenada.set(false);
    },
  });

  const cardStyle = useAnimatedStyle(() => {
    const x = translateX.get();
    const stack = Math.min(1, stackOf(cardIndex, front.get()));
    return {
      transform: [
        { translateX: x * gesto },
        { translateY: stack * PASO_DE_BORDE * escala },
        { rotate: `${(x / ROTATION_X) * MAX_ROTATION}deg` },
        { scale: 1 - stack * SCALE_STEP },
      ],
    };
  });
  const coverStyle = useAnimatedStyle(() => ({ opacity: coverOpacity(stackOf(cardIndex, front.get())) }));
  const shadowStyle = useAnimatedStyle(() => ({ opacity: 1 - coverOpacity(stackOf(cardIndex, front.get())) }));
  // Al enseñar el gesto la carta se mueve poco, pero la etiqueta se ve entera.
  const labelX = () => {
    'worklet';
    if (!indicate.get()) return 0;
    return ensenando.get() ? (translateX.get() / ENSENAR_A) * SWIPE_DISTANCE : translateX.get();
  };
  const saveStyle = useAnimatedStyle(() => ({ opacity: indicatorOpacity(labelX(), 1) }));
  const skipStyle = useAnimatedStyle(() => ({ opacity: indicatorOpacity(labelX(), -1) }));

  const isTop = position === 0;
  const queLleva = conAccesorios(accesorios);
  const seLee = [outfit.title, outfit.garments.map(({ name }) => name).join(', '), queLleva, `${outfit.matchPercent}% match`];
  const onAccion = ({ nativeEvent: { actionName } }: AccessibilityActionEvent) => {
    if (actionName === 'porque') onExplain(outfit);
    else onLectorDecide(actionName === 'guardar' ? 1 : -1);
  };
  return (
    <GestureDetector gesture={pan} touchAction="pan-y">
      <Animated.View
        ref={carta}
        style={[styles.card, { width: ancho, height: alto, zIndex: RENDERED_CARDS - position }, cardStyle]}
        accessible={isTop}
        accessibilityLabel={seLee.filter(Boolean).join('. ')}
        accessibilityActions={isTop ? ACCIONES : undefined}
        onAccessibilityAction={onAccion}
        accessibilityElementsHidden={!isTop}
        importantForAccessibility={isTop ? 'yes' : 'no-hide-descendants'}
      >
        <Animated.View
          style={[styles.capa, { borderRadius: radio, backgroundColor: tokens.lienzo, boxShadow: tokens.cartaSombra }, shadowStyle]}
        />
        <CaraDeLaCarta outfit={outfit} accesorios={accesorios} medidas={medidas} radio={radio} />
        {/* Mientras espera atrás se ve lisa, pero ya está dibujada con sus fotos. */}
        <Animated.View style={[styles.capa, { borderRadius: radio, backgroundColor: tokens.mazoBorde1 }, coverStyle]} />
        {/* Cada etiqueta va en la esquina contraria al movimiento: la otra ya se está yendo de la pantalla. */}
        <Animated.View style={[styles.etiqueta, styles.guardar, { backgroundColor: tokens.primary }, saveStyle]}>
          <Ionicons name="heart" size={20} color={tokens.onPrimary} />
          <Text style={[styles.etiquetaTexto, { color: tokens.onPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            Guardar
          </Text>
        </Animated.View>
        <Animated.View style={[styles.etiqueta, styles.otraIdea, { backgroundColor: tokens.lienzoTexto }, skipStyle]}>
          <Ionicons name="close" size={20} color={tokens.lienzo} />
          <Text style={[styles.etiquetaTexto, { color: tokens.lienzo }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            Otra idea
          </Text>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
});

const ACCIONES = [
  { name: 'guardar', label: 'Guardar outfit' },
  { name: 'otra', label: 'Otra idea' },
  { name: 'porque', label: 'Ver por qué combina' },
];

interface BordeProps {
  lugar: number; // 1 = el de la carta siguiente
  total: number;
  front: SharedValue<number>;
  medidas: MedidasDelMazo;
}

/** Lo que se ve de las ideas de atrás: el borde de abajo, liso y cada vez más angosto. */
const BordeDelMazo = memo(function BordeDelMazo({ lugar, total, front, medidas: { ancho, alto, escala } }: BordeProps) {
  const { tokens, transition } = useOutfitsTheme();
  const seVe = useAnimatedStyle(() => ({ opacity: edgeOpacity(lugar, total, front.get()) }));
  const transform = [{ translateY: lugar * PASO_DE_BORDE * escala }, { scale: 1 - lugar * SCALE_STEP }];
  return (
    <Animated.View style={[styles.card, { width: ancho, height: alto, transform }, seVe]} pointerEvents="none">
      <Animated.View
        style={[styles.capa, { borderRadius: CARD_RADIUS * escala, backgroundColor: lugar === 1 ? tokens.mazoBorde1 : tokens.mazoBorde2 }, transition]}
      />
    </Animated.View>
  );
});

const SIN_ACCESORIOS: readonly Garment[] = []; // siempre la misma lista: las cartas no se vuelven a dibujar

interface Props {
  outfits: readonly Outfit[];
  accesorios: ReadonlyMap<string, readonly Garment[]>; // los de cada idea, por su id
  index: number;
  savedCount: number | null; // null = todavía no se sabe
  onDecide: (outfit: Outfit, decision: DeckDecision) => void;
  onAdvance: () => void;
  onExplain: (outfit: Outfit) => void;
  onRestart: () => void;
  ensenar: boolean;
  onEnsenado: () => void;
}

export function OutfitDeck({
  outfits,
  accesorios,
  index,
  savedCount,
  onDecide,
  onAdvance,
  onExplain,
  onRestart,
  ensenar,
  onEnsenado,
}: Props) {
  const { tokens, transition, reducedMotion } = useOutfitsTheme();
  const topRef = useRef<SlotHandle>(null);
  const visible = useMemo(() => outfits.slice(index, index + RENDERED_CARDS), [outfits, index]);
  const top = visible[0];
  const deckKey = useMemo(() => outfits.map((outfit) => outfit.id).join('|'), [outfits]);

  // Frente del mazo en el hilo nativo: las cartas se ubican según su índice en el mazo completo, así avanzar no
  // tiene que "resetear" nada (la carta que se va ya llevó el frente al siguiente) y Deshacer solo lo hace volver uno.
  const front = useSharedValue(index);
  const frontTarget = useSharedValue(index);
  const frontDeckKey = useRef(deckKey);
  useEffect(() => {
    const sameDeck = frontDeckKey.current === deckKey;
    frontDeckKey.current = deckKey;
    scheduleOnUI(
      (target: number, same: boolean, reduced: boolean) => {
        'worklet';
        const move = frontMove(frontTarget.get(), target, same, reduced);
        if (move === 'keep') return;
        frontTarget.set(target);
        front.set(move === 'animate' ? withTiming(target, ADVANCE) : target);
      },
      index,
      sameDeck,
      reducedMotion,
    );
  }, [index, deckKey, reducedMotion, front, frontTarget]);

  // Por dónde salió cada carta: si Deshacer la trae de vuelta, entra desde ese costado.
  const [exits, setExits] = useState<Readonly<Record<string, Direction>>>({});
  const [shown, setShown] = useState({ index, deckKey });
  const [restored, setRestored] = useState<{ id: string; from: Direction } | null>(null);
  if (shown.index !== index || shown.deckKey !== deckKey) {
    const back = shown.deckKey === deckKey && index === shown.index - 1 ? outfits[index] : undefined;
    setShown({ index, deckKey });
    setRestored(back ? { id: back.id, from: exits[back.id] ?? -1 } : null);
  }

  // Guardar o descartar, con el swipe o con los botones: la háptica sale de acá (medio al guardar, leve al descartar).
  const decide = useCallback(
    (outfit: Outfit, decision: DeckDecision) => {
      decisionHaptic(decision);
      setExits((current) => ({ ...current, [outfit.id]: decision === 'save' ? 1 : -1 }));
      onDecide(outfit, decision);
      onEnsenado(); // ya sabe cómo se decide
    },
    [onDecide, onEnsenado],
  );

  // Si se decidió desde la carta con VoiceOver, el foco pasa a la que queda arriba: la otra se desmonta y se perdería.
  const pasarFoco = useRef(false);
  const tomarFoco = useCallback(() => {
    const toca = pasarFoco.current;
    pasarFoco.current = false;
    return toca;
  }, []);
  const final = useRef<TextInstance>(null);
  useEffect(() => {
    if (!top && tomarFoco() && final.current) AccessibilityInfo.sendAccessibilityEvent(final.current, 'focus');
  }, [top, tomarFoco]);
  const onLectorDecide = useCallback((direction: Direction) => {
    pasarFoco.current = true;
    topRef.current?.fly(direction);
  }, []);

  // La carta se achica entera hasta que el mazo, los botones y el encabezado de "Por estilo" se vean sin scrollear.
  const { width: windowWidth, height: windowHeight, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight(); // ya incluye el área segura de abajo
  const [measuredTop, setMeasuredTop] = useState<number | null>(null);
  // El mazo está en el contenido del scroll, que arranca en el borde de arriba de la pantalla: su y es la del window.
  const onDeckLayout = useCallback((event: LayoutChangeEvent) => setMeasuredTop(event.nativeEvent.layout.y), []);
  const baja = windowHeight < PANTALLA_BAJA;
  const deckTop = measuredTop ?? insets.top + ENCABEZADO_Y_FILA + (baja ? 4 : 8) * 2; // hasta que se mide de verdad
  const gapTop = baja ? 4 : 10;
  const gapActions = baja ? 10 : 14;
  const libre = windowHeight - tabBarHeight - TAB_BAR_CLEARANCE - MAIN_BUTTON - gapActions - gapTop - deckTop;
  const available = libre - lugarDelEncabezado(libre, fontScale); // abajo asoma "Por estilo"
  const medidas = useMemo(() => medidasDelMazo(windowWidth, available, fontScale), [windowWidth, available, fontScale]);

  if (!top) {
    return (
      <Animated.View style={[styles.empty, { borderColor: tokens.line }, transition]}>
        <Ionicons name="checkmark-circle-outline" size={36} color={tokens.accent} />
        <Animated.Text ref={final} style={[styles.emptyTitle, { color: tokens.text }, transition]} accessibilityRole="header">
          Viste todas las ideas
        </Animated.Text>
        <Animated.Text style={[styles.emptyDetail, { color: tokens.sub }, transition]}>
          {savedCount === null ? null : `Guardaste ${savedCount}. `}Sumá más prendas a tu placard para recibir combinaciones nuevas.
        </Animated.Text>
        <PressableScale
          onPress={onRestart}
          accessibilityRole="button"
          accessibilityLabel="Volver a mirar las ideas"
          style={[styles.restart, { backgroundColor: tokens.primary }]}
        >
          <Text style={[styles.restartLabel, { color: tokens.onPrimary }]}>Volver a mirar</Text>
        </PressableScale>
      </Animated.View>
    );
  }

  return (
    <View style={styles.deck} onLayout={onDeckLayout}>
      <View style={{ width: medidas.ancho, height: medidas.alto + medidas.asoman, marginTop: gapTop }}>
        {Array.from({ length: BORDES }, (_, i) => (
          <BordeDelMazo key={i} lugar={BORDES - i} total={outfits.length} front={front} medidas={medidas} />
        ))}
        {/* Las cartas conservan su key al avanzar: suben de posición siguiendo el frente, sin volver a montarse. */}
        {visible.map((outfit, position) => (
          <DeckSlot
            key={outfit.id}
            ref={position === 0 ? topRef : undefined}
            outfit={outfit}
            accesorios={accesorios.get(outfit.id) ?? SIN_ACCESORIOS}
            cardIndex={index + position}
            position={position}
            front={front}
            frontTarget={frontTarget}
            enterFrom={restored?.id === outfit.id ? restored.from : 0}
            reducedMotion={reducedMotion}
            onDecide={decide}
            onGone={onAdvance}
            medidas={medidas}
            ensenar={ensenar}
            onEnsenado={onEnsenado}
            onExplain={onExplain}
            onLectorDecide={onLectorDecide}
            tomarFoco={tomarFoco}
          />
        ))}
      </View>

      <View style={[styles.actions, { marginTop: gapActions }]}>
        <RoundButton
          size={SIDE_BUTTON}
          icon="close"
          color={tokens.xButton}
          label="Otra idea"
          background={tokens.card}
          border={tokens.cardBorder}
          onPress={() => topRef.current?.fly(-1)}
        />
        <RoundButton
          size={MAIN_BUTTON}
          icon="heart"
          color={tokens.onPrimary}
          label="Guardar outfit"
          background={tokens.primary}
          onPress={() => topRef.current?.fly(1)}
        />
        <RoundButton
          size={SIDE_BUTTON}
          icon="information-circle-outline"
          color={tokens.info}
          label="Ver por qué combina"
          background={tokens.card}
          border={tokens.cardBorder}
          onPress={() => onExplain(top)}
        />
      </View>
    </View>
  );
}

interface RoundButtonProps {
  size: number;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  label: string;
  background: string;
  border?: string;
  onPress: () => void;
}

const RoundButton = memo(function RoundButton({ size, icon, color, label, background, border, onPress }: RoundButtonProps) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        styles.round,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: background },
        border ? { borderWidth: 1, borderColor: border } : null,
      ]}
    >
      <Ionicons name={icon} size={size * 0.42} color={color} />
    </PressableScale>
  );
});

const styles = StyleSheet.create({
  deck: { alignItems: 'center' },
  // Las de atrás solo asoman hacia abajo: no dibujan nada por encima de la carta.
  card: { position: 'absolute', top: 0, left: 0, transformOrigin: 'center bottom' },
  capa: { ...StyleSheet.absoluteFill, pointerEvents: 'none' },
  etiqueta: {
    position: 'absolute',
    top: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    pointerEvents: 'none',
  },
  guardar: { left: 16 },
  otraIdea: { right: 16 },
  etiquetaTexto: { fontSize: 17, fontWeight: '700' },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18 },
  round: { alignItems: 'center', justifyContent: 'center' },
  empty: {
    marginHorizontal: 20,
    marginTop: 16,
    padding: 24,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  emptyDetail: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  restart: { marginTop: 8, minHeight: 44, paddingHorizontal: 22, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  restartLabel: { fontSize: 15, fontWeight: '600' },
});
