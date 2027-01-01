import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useBottomTabBarHeight } from 'expo-router/js-tabs';
import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { readableOn } from '../../../core/utils/color';
import { CATEGORY_ZONE, type Garment } from '../../../domain/entities/Garment';
import type { Outfit } from '../../../domain/entities/Outfit';
import { paletteDots } from '../../../domain/services/outfitPalette';
import { conAccesorios } from '../../outfits/accesoriosEnFrase';
import { decisionHaptic, thresholdHaptic } from '../../outfits/deckHaptics';
import { paletteLabel } from '../../outfits/deckAppearance';
import {
  EXIT_X,
  crossedOutward,
  dragFront,
  exitDuration,
  frontMove,
  indicatorOpacity,
  releaseDirection,
  returnVelocity,
  stackOf,
  stackOpacity,
  stackPlacement,
  thresholdZone,
  type Direction,
  type Side,
} from '../../outfits/deckPhysics';
import { PAPER, useOutfitsTheme } from '../../outfits/outfitsTheme';
import { PressableScale } from '../PressableScale';
import { Silhouette } from './GarmentSilhouettes';

const MAX_PALETTE_DOTS = 5; // tres prendas y hasta dos acentos de sus detalles

export type DeckDecision = 'save' | 'skip';

const CARD_WIDTH = 310;
const CARD_HEIGHT = 372;
const FACE_TOP = 232; // zona de fotos sin calzado; la zona crema de abajo completa CARD_HEIGHT
const SHOE_EXTRA = 30; // con calzado, la zona de fotos pasa de 232 a 262
// Cuadros de las fotos: el color del look ya no lo da un fondo, así que la ropa ocupa más de la zona de fotos.
const PHOTO_WIDTH = 132; // antes 124×168
const PHOTO_HEIGHT = 180;
const PHOTO_SIDE = 14; // con la inclinación de ±4°, quedan ~8 de aire al borde y ~6 entre las dos fotos
const PHOTO_TOP = (FACE_TOP - PHOTO_HEIGHT - 4) / 2; // centradas: la de la derecha baja 4
const COMPACT_WIDTH = 132; // con calzado debajo; antes 116×140
const COMPACT_HEIGHT = 144;
const COMPACT_TOP = 12;
// Cuadro ancho: una foto cuadrada se ve entera y centrada, con el fondo claro a los costados.
const SHOE_WIDTH = 190;
const SHOE_HEIGHT = 76;
const SHOE_TOP = 176;
// Accesorios: uno a cada costado del calzado, a su altura. Con dos, el calzado se angosta; con uno, queda centrado en lo que sobra.
const ACCESORIO_WIDTH = 66;
const ACCESORIO_HEIGHT = 72;
const ACCESORIO_SIDE = 10;
const ACCESORIO_TOP = SHOE_TOP + (SHOE_HEIGHT - ACCESORIO_HEIGHT) / 2;
const SHOE_WIDTH_ENTRE_DOS = 138;
const SHOE_LEFT_CON_UNO = (ACCESORIO_SIDE + ACCESORIO_WIDTH + CARD_WIDTH - SHOE_WIDTH) / 2;
const PLUS_SIZE = 32;
const PLUS_SHOE_SIZE = 26;
const VISIBLE_CARDS = 3;
// Se monta una carta más, invisible justo detrás de la última: al avanzar aparece con un fundido y, con Deshacer,
// la última se va con un fundido en vez de desaparecer de golpe.
const RENDERED_CARDS = VISIBLE_CARDS + 1;
const Y_STEP = 14;
const STACK_PEEK = (VISIBLE_CARDS - 1) * Y_STEP; // lo que asoman por debajo las cartas de atrás
const SCALE_STEP = 0.06;
const PANEL_PADDING = 22; // margen del fondo redondeado alrededor de las cartas
const PANEL_GAP = 12; // aire entre el fondo del mazo y lo que tiene arriba (rótulo) y abajo (botones)
const PANEL_RADIUS = 38;
const MAIN_BUTTON = 72; // el corazón, el más alto de la fila de botones
const HELP_MARGIN = 10;
const HELP_LINE = 18;
// La ayuda deja libre la columna del botón luna/sol flotante (right 16 + 48 de ancho + aire).
const HELP_SIDE = 68;
// Escala del mazo según el alto de la pantalla: el mazo más alto (con calzado) + botones + ayuda entran arriba de la tab bar.
const TALLEST_PANEL = PANEL_PADDING * 2 + CARD_HEIGHT + SHOE_EXTRA + STACK_PEEK; // 474
const BELOW_PANEL = PANEL_GAP + MAIN_BUTTON + HELP_MARGIN + HELP_LINE; // 112
const TAB_BAR_CLEARANCE = 8;
const MIN_SCALE = 0.72; // con letra muy grande no se achica más: la pantalla scrollea
const DECK_TOP_ESTIMATE = 8 + 74 + 36; // padding + encabezado + fila "Por color" (dos renglones), hasta que se mide de verdad
const MAX_ROTATION = 18; // la rotación sigue a x también al salir: la carta se va con la inclinación que traía
// Umbral, velocidades y salida: ver outfits/deckPhysics (todo en unidades de la carta, antes de escalar el stage).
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
// Indicación al arrastrar (medidas de la carta, se escalan con ella).
const CARD_RADIUS = 28;
const SAVE_BORDER = 4;
const HEART_BADGE = 72; // como el botón del corazón
const HEART_ICON = 34;
const INDICATOR_MIN_SCALE = 0.7; // el corazón y el chip crecen hasta su tamaño a medida que aparecen

const shoeOf = (outfit: Outfit) => outfit.garments.find((garment) => CATEGORY_ZONE[garment.category] === 'pies') ?? null;
const cardHeight = (outfit: Outfit) => CARD_HEIGHT + (shoeOf(outfit) ? SHOE_EXTRA : 0);
const photoZoneHeight = (outfit: Outfit) => FACE_TOP + (shoeOf(outfit) ? SHOE_EXTRA : 0);

const CardPhoto = memo(function CardPhoto({
  garment,
  side,
  compact,
}: {
  garment: Garment;
  side: 'left' | 'right';
  compact: boolean; // con calzado debajo, las dos fotos van más chicas y más arriba
}) {
  const { tokens } = useOutfitsTheme();
  // La foto va entera (contain): el fondo claro de tarjeta llena lo que sobra del cuadro.
  const backgroundColor = garment.imageUri ? tokens.photoCell : garment.colorHex;
  const position = compact
    ? side === 'left'
      ? styles.photoLeftCompact
      : styles.photoRightCompact
    : side === 'left'
      ? styles.photoLeft
      : styles.photoRight;
  return (
    <View style={[styles.photo, compact && styles.photoCompact, position, { backgroundColor }]}>
      {garment.imageUri ? (
        <Image source={{ uri: garment.imageUri }} style={StyleSheet.absoluteFill} contentFit="contain" recyclingKey={garment.id} />
      ) : (
        <Ionicons name="shirt-outline" size={44} color="rgba(255,255,255,0.85)" />
      )}
    </View>
  );
});

/** Cuadro ancho del calzado: la foto entera, como las de arriba y abajo, o, sin foto, la silueta punteada. */
const ShoePhoto = memo(function ShoePhoto({ garment, accesorios }: { garment: Garment; accesorios: number }) {
  const { tokens } = useOutfitsTheme();
  const backgroundColor = garment.imageUri ? tokens.photoCell : garment.colorHex;
  return (
    <View style={[styles.shoe, accesorios === 1 && styles.shoeConUno, accesorios > 1 && styles.shoeEntreDos, { backgroundColor }]}>
      {garment.imageUri ? (
        <Image source={{ uri: garment.imageUri }} style={StyleSheet.absoluteFill} contentFit="contain" recyclingKey={garment.id} />
      ) : (
        <Silhouette zone="pies" color={null} size={1.4} dashColor={readableOn(garment.colorHex)} />
      )}
    </View>
  );
});

/** Un accesorio sugerido, con la foto entera como el calzado. */
const AccesorioPhoto = memo(function AccesorioPhoto({ garment, side }: { garment: Garment; side: 'left' | 'right' }) {
  const { tokens } = useOutfitsTheme();
  const backgroundColor = garment.imageUri ? tokens.photoCell : garment.colorHex;
  return (
    <View style={[styles.accesorio, side === 'left' ? styles.accesorioLeft : styles.accesorioRight, { backgroundColor }]}>
      {garment.imageUri ? (
        <Image source={{ uri: garment.imageUri }} style={StyleSheet.absoluteFill} contentFit="contain" recyclingKey={garment.id} />
      ) : (
        <Ionicons name="pricetag-outline" size={26} color={readableOn(garment.colorHex)} />
      )}
    </View>
  );
});

const CardFace = memo(function CardFace({ outfit, accesorios }: { outfit: Outfit; accesorios: readonly Garment[] }) {
  const { tokens, transition } = useOutfitsTheme();
  const shoe = shoeOf(outfit);
  const [first, second] = outfit.garments.filter((garment) => garment !== shoe);
  const compact = shoe !== null;
  const [izquierda, derecha] = accesorios;
  return (
    <View style={styles.face}>
      {/* Fondo liso del tema: el color del look se cuenta solo con los puntos de paleta. */}
      <Animated.View
        style={[styles.faceTop, compact && styles.faceTopWithShoe, { backgroundColor: tokens.photoSurface }, transition]}
      >
        {first ? <CardPhoto garment={first} side="left" compact={compact} /> : null}
        {second ? <CardPhoto garment={second} side="right" compact={compact} /> : null}
        <View style={[styles.plus, compact && styles.plusCompact]}>
          <Ionicons name="add" size={20} color={PAPER.heart} />
        </View>
        {shoe ? (
          <>
            {izquierda ? <AccesorioPhoto garment={izquierda} side="left" /> : null}
            {derecha ? <AccesorioPhoto garment={derecha} side="right" /> : null}
            <ShoePhoto garment={shoe} accesorios={accesorios.length} />
            <View style={[styles.plus, styles.plusShoe, accesorios.length === 1 && styles.plusShoeConUno]}>
              <Ionicons name="add" size={16} color={PAPER.heart} />
            </View>
          </>
        ) : null}
      </Animated.View>
      <View style={styles.faceBottom}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.2}>
            {outfit.title}
          </Text>
          <View style={styles.matchPill}>
            <Text style={styles.matchLabel} maxFontSizeMultiplier={1.2}>
              {outfit.matchPercent}% match
            </Text>
          </View>
        </View>
        <Text style={styles.description} numberOfLines={2} maxFontSizeMultiplier={1.2}>
          {outfit.description}
        </Text>
        <View style={styles.paletteRow}>
          {/* El principal de cada prenda y sus secundarios vivos: lo mismo que se evalúa en el color del look. */}
          {paletteDots(outfit.garments)
            .slice(0, MAX_PALETTE_DOTS)
            .map((color, index) => (
              <View key={`${color.hex}-${index}`} style={[styles.paletteDot, { backgroundColor: color.hex }]} />
            ))}
          <Text style={styles.paletteLabel} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            {outfit.sharedStyle ? `${paletteLabel(outfit)} · ${outfit.sharedStyle}` : paletteLabel(outfit)}
          </Text>
        </View>
      </View>
    </View>
  );
});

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
  scale: number; // el stage se dibuja escalado: el arrastre se pasa a la escala de la carta para que siga al dedo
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
  scale,
  ref,
}: SlotProps) {
  const { tokens } = useOutfitsTheme();
  // Restaurada con Deshacer: arranca afuera, del lado por donde se fue (con movimiento reducido, ya en el centro).
  const translateX = useSharedValue(reducedMotion ? 0 : enterFrom * EXIT_X);
  const startX = useSharedValue(0); // dónde estaba la carta al empezar el arrastre (puede agarrarse mientras vuelve)
  const leaving = useSharedValue(false);
  const zone = useSharedValue<Side>(0); // de qué lado del umbral está el dedo (con histéresis)
  // Mientras entra una carta restaurada no se muestra la indicación: no es una decisión.
  const indicate = useSharedValue(reducedMotion || enterFrom === 0);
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

  const decide = useCallback(
    (direction: Direction) => onDecide(outfit, direction === 1 ? 'save' : 'skip'),
    [onDecide, outfit],
  );

  const leave = (direction: Direction, velocityX: number) => {
    'worklet';
    if (leaving.get()) return;
    leaving.set(true);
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
    onActivate: () => {
      if (leaving.get()) return;
      cancelAnimation(translateX); // agarrada mientras volvía o entraba: sigue desde donde está
      startX.set(translateX.get());
      indicate.set(true);
      zone.set(thresholdZone(translateX.get(), 0)); // agarrarla ya del otro lado del umbral no vibra: no cruzó nada
    },
    onUpdate: (event) => {
      if (leaving.get()) return;
      const x = startX.get() + event.translationX / scale;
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
      const velocityX = event.velocityX / scale;
      const direction = event.canceled ? 0 : releaseDirection(velocityX, thresholdZone(translateX.get(), zone.get()));
      if (direction === 0) backToCenter(velocityX);
      else leave(direction, velocityX);
    },
    onFinalize: () => {
      zone.set(0);
    },
  });

  const cardStyle = useAnimatedStyle(() => {
    const x = translateX.get();
    const stack = stackOf(cardIndex, front.get());
    const placed = stackPlacement(stack, VISIBLE_CARDS);
    return {
      opacity: stackOpacity(stack, VISIBLE_CARDS),
      transform: [
        { translateX: x },
        { translateY: placed * Y_STEP },
        { rotate: `${(x / CARD_WIDTH) * MAX_ROTATION}deg` },
        { scale: 1 - placed * SCALE_STEP },
      ],
    };
  });
  const saveBorderStyle = useAnimatedStyle(() => ({
    opacity: indicate.get() ? indicatorOpacity(translateX.get(), 1) : 0,
  }));
  const heartStyle = useAnimatedStyle(() => {
    const opacity = indicate.get() ? indicatorOpacity(translateX.get(), 1) : 0;
    const grow = reducedMotion ? 1 : INDICATOR_MIN_SCALE + (1 - INDICATOR_MIN_SCALE) * opacity;
    return { opacity, transform: [{ scale: grow }] };
  });
  const skipStyle = useAnimatedStyle(() => {
    const opacity = indicate.get() ? indicatorOpacity(translateX.get(), -1) : 0;
    const grow = reducedMotion ? 1 : INDICATOR_MIN_SCALE + (1 - INDICATOR_MIN_SCALE) * opacity;
    return { opacity, transform: [{ scale: grow }] };
  });

  const isTop = position === 0;
  const queLleva = conAccesorios(accesorios);
  const zoneHeight = { height: photoZoneHeight(outfit) };
  return (
    <GestureDetector gesture={pan} touchAction="pan-y">
      <Animated.View
        style={[styles.card, { height: cardHeight(outfit), zIndex: RENDERED_CARDS - position }, cardStyle]}
        accessible={isTop}
        accessibilityLabel={`${outfit.title}, ${outfit.matchPercent}% match. ${outfit.description}${queLleva ? `. ${queLleva}` : ''}`}
        accessibilityElementsHidden={!isTop}
        importantForAccessibility={isTop ? 'yes' : 'no-hide-descendants'}
      >
        <CardFace outfit={outfit} accesorios={accesorios} />
        {/* Indicación al arrastrar, con opacidad según la distancia (llena en el umbral de decisión).
            A la derecha: borde terracota y corazón, como el botón de guardar. A la izquierda: "Otra idea" en tono neutro.
            Van centrados en la zona de fotos: no tapan el título ni el match. */}
        <Animated.View style={[styles.saveBorder, { borderColor: tokens.primary }, saveBorderStyle]} />
        <Animated.View style={[styles.indicatorZone, zoneHeight, heartStyle]}>
          <View style={[styles.heartBadge, { backgroundColor: tokens.primary }]}>
            <Ionicons name="heart" size={HEART_ICON} color={tokens.onPrimary} />
          </View>
        </Animated.View>
        <Animated.View style={[styles.indicatorZone, zoneHeight, skipStyle]}>
          <View style={[styles.skipChip, { backgroundColor: tokens.card, borderColor: tokens.line }]}>
            <Ionicons name="close" size={20} color={tokens.sub} />
            <Text style={[styles.skipLabel, { color: tokens.sub }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
              Otra idea
            </Text>
          </View>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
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
}

export function OutfitDeck({ outfits, accesorios, index, savedCount, onDecide, onAdvance, onExplain, onRestart }: Props) {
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
    },
    [onDecide],
  );

  // En pantallas bajas (375×667) la carta se achica entera, con sus fotos, el calzado y las cartas que asoman,
  // para que mazo, botones y ayuda se vean sin scrollear. En un iPhone grande queda en 1.
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight(); // ya incluye el área segura de abajo
  const [measuredTop, setMeasuredTop] = useState<number | null>(null);
  // El mazo está en el contenido del scroll, que arranca en el borde de arriba de la pantalla: su y es la del window.
  const onDeckLayout = useCallback((event: LayoutChangeEvent) => setMeasuredTop(event.nativeEvent.layout.y), []);
  const deckTop = measuredTop ?? insets.top + DECK_TOP_ESTIMATE;
  const available = windowHeight - tabBarHeight - TAB_BAR_CLEARANCE - BELOW_PANEL - (deckTop + PANEL_GAP);
  const scale = Math.max(MIN_SCALE, Math.min(1, Math.floor((available / TALLEST_PANEL) * 100) / 100));

  if (!top) {
    return (
      <Animated.View style={[styles.empty, { borderColor: tokens.line }, transition]}>
        <Ionicons name="checkmark-circle-outline" size={36} color={tokens.accent} />
        <Animated.Text style={[styles.emptyTitle, { color: tokens.text }, transition]} accessibilityRole="header">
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
      {/* El fondo del mazo va en flujo y envuelve a las cartas: su alto incluye lo que asoman las de atrás,
          así nunca invade el encabezado ni los botones, sin importar cuántas líneas tenga el rótulo.
          Es liso, del color de tarjeta del tema: ya no se tiñe con el color de cada look. */}
      <Animated.View
        style={[
          styles.panel,
          { padding: PANEL_PADDING * scale, borderRadius: PANEL_RADIUS * scale },
          { backgroundColor: tokens.card },
          transition,
        ]}
      >
        {/* El marco ocupa el tamaño ya escalado; adentro el stage mantiene las medidas de diseño y se escala desde arriba. */}
        <View style={{ width: CARD_WIDTH * scale, height: (cardHeight(top) + STACK_PEEK) * scale }}>
          <View style={[styles.stage, { height: cardHeight(top) + STACK_PEEK }, scale < 1 && { transform: [{ scale }] }]}>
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
                scale={scale}
              />
            ))}
          </View>
        </View>
      </Animated.View>

      <View style={styles.actions}>
        <RoundButton
          size={60}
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
          size={60}
          icon="information-circle-outline"
          color={tokens.info}
          label="Ver por qué combina"
          background={tokens.card}
          border={tokens.cardBorder}
          onPress={() => onExplain(top)}
        />
      </View>
      <Animated.Text
        style={[styles.help, { color: tokens.sub }, transition]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
        maxFontSizeMultiplier={1.2}
        accessibilityLabel="Deslizá a la derecha para guardar, a la izquierda para otra idea"
      >
        Deslizá → para guardar, ← para otra idea
      </Animated.Text>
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
  // Las cartas de atrás solo asoman hacia abajo (translateY positivo, origen abajo): no dibujan nada por encima del stage.
  panel: { marginTop: PANEL_GAP }, // padding y radio van escalados con el mazo
  stage: { width: CARD_WIDTH, transformOrigin: 'left top' }, // alto: la carta de arriba + lo que asoman las de atrás
  card: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: CARD_WIDTH,
    borderRadius: CARD_RADIUS,
    backgroundColor: PAPER.background,
    boxShadow: '0px 10px 24px rgba(0,0,0,0.22)',
    transformOrigin: 'center bottom', // las cartas de abajo asoman por debajo: alto de la carta + STACK_PEEK = el contenedor
  },
  face: { flex: 1, borderRadius: CARD_RADIUS, overflow: 'hidden' },
  faceTop: { height: FACE_TOP },
  faceTopWithShoe: { height: FACE_TOP + SHOE_EXTRA },
  photo: {
    position: 'absolute',
    width: PHOTO_WIDTH,
    height: PHOTO_HEIGHT,
    borderRadius: 18,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0px 6px 14px rgba(0,0,0,0.2)',
  },
  photoLeft: { left: PHOTO_SIDE, top: PHOTO_TOP, transform: [{ rotate: '-4deg' }] },
  photoRight: { right: PHOTO_SIDE, top: PHOTO_TOP + 4, transform: [{ rotate: '4deg' }] },
  photoCompact: { width: COMPACT_WIDTH, height: COMPACT_HEIGHT },
  photoLeftCompact: { left: PHOTO_SIDE, top: COMPACT_TOP, transform: [{ rotate: '-4deg' }] },
  photoRightCompact: { right: PHOTO_SIDE, top: COMPACT_TOP + 4, transform: [{ rotate: '4deg' }] },
  shoe: {
    position: 'absolute',
    left: (CARD_WIDTH - SHOE_WIDTH) / 2,
    top: SHOE_TOP,
    width: SHOE_WIDTH,
    height: SHOE_HEIGHT,
    borderRadius: 16,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0px 6px 14px rgba(0,0,0,0.2)',
    transform: [{ rotate: '-2deg' }],
  },
  shoeConUno: { left: SHOE_LEFT_CON_UNO },
  shoeEntreDos: { left: (CARD_WIDTH - SHOE_WIDTH_ENTRE_DOS) / 2, width: SHOE_WIDTH_ENTRE_DOS },
  accesorio: {
    position: 'absolute',
    top: ACCESORIO_TOP,
    width: ACCESORIO_WIDTH,
    height: ACCESORIO_HEIGHT,
    borderRadius: 16,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0px 6px 14px rgba(0,0,0,0.2)',
  },
  accesorioLeft: { left: ACCESORIO_SIDE, transform: [{ rotate: '-5deg' }] },
  accesorioRight: { right: ACCESORIO_SIDE, transform: [{ rotate: '5deg' }] },
  // Cada "+" queda centrado entre las dos fotos (y el del calzado, sobre el borde de arriba de su cuadro).
  plus: {
    position: 'absolute',
    left: (CARD_WIDTH - PLUS_SIZE) / 2,
    top: PHOTO_TOP + (PHOTO_HEIGHT + 4 - PLUS_SIZE) / 2,
    width: PLUS_SIZE,
    height: PLUS_SIZE,
    borderRadius: PLUS_SIZE / 2,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusCompact: { top: COMPACT_TOP + (COMPACT_HEIGHT + 4 - PLUS_SIZE) / 2 },
  plusShoe: {
    left: (CARD_WIDTH - PLUS_SHOE_SIZE) / 2,
    top: SHOE_TOP - PLUS_SHOE_SIZE / 2,
    width: PLUS_SHOE_SIZE,
    height: PLUS_SHOE_SIZE,
    borderRadius: PLUS_SHOE_SIZE / 2,
  },
  plusShoeConUno: { left: SHOE_LEFT_CON_UNO + (SHOE_WIDTH - PLUS_SHOE_SIZE) / 2 },
  faceBottom: { height: 140, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: PAPER.background, gap: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 22, lineHeight: 25, fontWeight: '700', color: PAPER.text },
  matchPill: { backgroundColor: PAPER.matchFill, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  matchLabel: { fontSize: 12, fontWeight: '700', color: PAPER.matchText },
  description: { fontSize: 14, lineHeight: 18, color: PAPER.sub },
  paletteRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 'auto' },
  paletteDot: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)' },
  paletteLabel: { flex: 1, marginLeft: 5, fontSize: 13, color: PAPER.sub },
  // Indicación al arrastrar: capas encima de la carta que no cambian su layout ni toman toques.
  saveBorder: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: CARD_RADIUS,
    borderWidth: SAVE_BORDER,
    pointerEvents: 'none',
  },
  indicatorZone: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' },
  heartBadge: { width: HEART_BADGE, height: HEART_BADGE, borderRadius: HEART_BADGE / 2, alignItems: 'center', justifyContent: 'center' },
  skipChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 22,
    borderWidth: 1.5,
  },
  skipLabel: { fontSize: 17, fontWeight: '700' },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18, marginTop: PANEL_GAP },
  round: { alignItems: 'center', justifyContent: 'center' },
  help: { fontSize: 13, lineHeight: HELP_LINE, textAlign: 'center', marginTop: HELP_MARGIN, paddingHorizontal: HELP_SIDE, alignSelf: 'stretch' },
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
