import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { PHOTO_VIEWER_BACKGROUND } from '../../../core/theme/palettes';
import { useTapaAvisos } from '../../state/avisosDeTodaLaApp';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';

const MAX_WIDTH = 480; // en la web se ve como un celular
const MAX_HEIGHT = 0.88; // del alto de la pantalla: siempre asoma la ficha detrás
const BACKDROP_OPACITY = 0.5;
const ENTER = { duration: 280, easing: Easing.out(Easing.cubic) };
const EXIT = { duration: 200, easing: Easing.in(Easing.quad) };
/** Desde acá, soltar cierra la hoja: por distancia o por un tirón rápido. */
const CLOSE_DISTANCE = 90;
const CLOSE_VELOCITY = 800;

interface Props {
  title: string;
  subtitle: string;
  doneLabel?: string;
  doneDisabled?: boolean;
  onDone: () => void; // aplica los cambios; la hoja se cierra sola después
  onClosed: () => void; // terminó de bajar, con o sin "Listo"
  ownScroll?: boolean; // el contenido trae su propia lista: una virtualizada no puede ir dentro de otro scroll
  children: ReactNode;
}

/** Hoja que sube desde abajo. Solo "Listo" aplica: la X, tocar afuera o deslizar hacia abajo la cierran sin cambios. */
export function EditSheet({ title, subtitle, doneLabel = 'Listo', doneDisabled = false, onDone, onClosed, ownScroll = false, children }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const translateY = useSharedValue(reducedMotion ? 0 : height);
  const closing = useRef(false);
  useTapaAvisos(true); // está montada solo mientras se ve

  useEffect(() => {
    if (!reducedMotion) translateY.set(withTiming(0, ENTER));
  }, [reducedMotion, translateY]);

  const slideOut = () => {
    'worklet';
    // Se cierra aunque la animación se corte (por ejemplo, si la arrastran mientras baja): si no, quedaría trabada.
    translateY.set(withTiming(height, EXIT, () => scheduleOnRN(onClosed)));
  };

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    if (reducedMotion) onClosed();
    else scheduleOnUI(slideOut);
  };

  const done = () => {
    if (closing.current) return;
    onDone();
    close();
  };

  const pan = usePanGesture({
    activeOffsetY: 8,
    onUpdate: (event) => {
      translateY.set(Math.max(0, event.translationY));
    },
    onDeactivate: (event) => {
      if (!event.canceled && (event.translationY > CLOSE_DISTANCE || event.velocityY > CLOSE_VELOCITY)) scheduleOnRN(close);
      else translateY.set(withTiming(0, ENTER));
    },
  });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.get() }] }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: BACKDROP_OPACITY * (1 - Math.min(1, translateY.get() / height)) }));

  return (
    // aria-label: en la web el Modal es un diálogo y necesita nombre.
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={close} aria-label={title}>
      {/* Un Modal es otra ventana: los gestos necesitan su propia raíz. */}
      <GestureHandlerRootView style={styles.root}>
        {/* Tocar afuera cierra. No es un botón: el lector de pantalla ya tiene la X, y si no leería "Cerrar" dos veces. */}
        <Animated.View
          style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}
          onStartShouldSetResponder={() => true}
          onResponderRelease={close}
        />
        <Animated.View
          style={[styles.sheet, { maxHeight: height * MAX_HEIGHT, paddingBottom: Math.max(insets.bottom, 16) }, sheetStyle]}
          accessibilityViewIsModal
          onAccessibilityEscape={close}
        >
          <GestureDetector gesture={pan}>
            <View style={styles.top}>
              <View style={styles.handle} />
              <View style={styles.header}>
                <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={1.5}>
                  {title}
                </Text>
                <Pressable
                  onPress={close}
                  accessibilityRole="button"
                  accessibilityLabel="Cerrar sin aplicar los cambios"
                  style={styles.closeArea}
                >
                  <View style={styles.close}>
                    <Ionicons name="close" size={20} color={colors.textMuted} />
                  </View>
                </Pressable>
              </View>
              <Text style={styles.subtitle}>{subtitle}</Text>
            </View>
          </GestureDetector>
          {ownScroll ? (
            <View style={styles.scroll}>{children}</View>
          ) : (
            <ScrollView style={styles.scroll} contentContainerStyle={styles.body} alwaysBounceVertical={false}>
              {children}
            </ScrollView>
          )}
          <Pressable
            onPress={done}
            disabled={doneDisabled}
            accessibilityRole="button"
            accessibilityState={{ disabled: doneDisabled }}
            style={[styles.done, doneDisabled && styles.doneDisabled]}
          >
            <Text style={styles.doneLabel} maxFontSizeMultiplier={1.6}>
              {doneLabel}
            </Text>
          </Pressable>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: PHOTO_VIEWER_BACKGROUND }, // oscuro en los dos modos
  sheet: {
    width: '100%',
    maxWidth: MAX_WIDTH,
    alignSelf: 'center',
    backgroundColor: colors.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  top: { paddingHorizontal: 20, paddingBottom: 14 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line, marginTop: 8, marginBottom: 4 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { flex: 1, fontSize: 22, fontWeight: '700', color: colors.text },
  closeArea: { width: 44, height: 44, marginRight: -6, alignItems: 'center', justifyContent: 'center' },
  close: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.fillMuted, alignItems: 'center', justifyContent: 'center' },
  subtitle: { fontSize: 14, lineHeight: 19, color: colors.textMuted },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { paddingHorizontal: 20, paddingBottom: 16, gap: 18 },
  done: {
    height: 50,
    marginHorizontal: 20,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneDisabled: { opacity: 0.4 },
  doneLabel: { fontSize: 17, fontWeight: '600', color: colors.onPrimary },
}));
