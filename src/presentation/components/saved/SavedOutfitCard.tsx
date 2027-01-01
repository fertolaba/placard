import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { conAccesorios } from '../../outfits/accesoriosEnFrase';
import { PAPER, useOutfitsTheme } from '../../outfits/outfitsTheme';
import type { SavedOutfitView } from '../../outfits/savedOutfitView';
import { SavedOutfitCollage } from './SavedOutfitCollage';

const ENTERING = FadeInDown.duration(350).withInitialValues({ opacity: 0, transform: [{ translateY: 12 }] });
/** Cuando exista compartir en historias, pasar a true para mostrar el botón. */
const SHARE_READY: boolean = false;
const SHARE_ICON = 'M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6';
const CARD_RADIUS = 22;
const CARD_BORDER = 1;

interface Props {
  view: SavedOutfitView;
  width: number;
  onRemove: (view: SavedOutfitView) => void;
  onOpen: (view: SavedOutfitView) => void;
}

export const SavedOutfitCard = memo(function SavedOutfitCard({ view, width, onRemove, onOpen }: Props) {
  const { tokens, transition, reducedMotion } = useOutfitsTheme();
  const { variant, title, origin, conflict, propio } = view;
  const matchLabel = !variant.complete ? 'Incompleto' : propio ? 'Lo armaste vos' : `${variant.matchPercent}% match`;
  // Un look guardado antes de una regla nueva que ahora la rompe: se avisa, pero no se borra.
  const statusLabel = conflict ? `${matchLabel}. Ya no combina` : matchLabel;

  const conQue = conAccesorios(view.accesorios);

  return (
    <Animated.View entering={reducedMotion ? undefined : ENTERING} style={{ width }}>
      <Animated.View style={[styles.card, { backgroundColor: tokens.card, borderColor: tokens.cardBorder }, transition]}>
        {/* Lo lee el lector de pantalla desde la zona táctil de abajo: un toque que envolviera a los botones los escondería. */}
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {/* Las fotos son las protagonistas: sin degradé ni tinte por look, sobre el color liso de la carta. */}
          <SavedOutfitCollage
            top={variant.top}
            bottom={variant.bottom}
            shoe={variant.shoe}
            extras={view.extras}
            accesorios={view.accesorios}
            styleId={view.saved.styleId}
            cornerRadius={CARD_RADIUS - CARD_BORDER}
          />
          <View style={styles.bottom}>
            <Animated.Text style={[styles.origin, { color: tokens.accent }, transition]} numberOfLines={1}>
              {origin.toUpperCase()}
            </Animated.Text>
            <Animated.Text style={[styles.title, { color: tokens.text }, transition]} numberOfLines={2}>
              {title}
            </Animated.Text>
            <View style={styles.matchRow}>
              <Animated.Text style={[styles.match, { color: tokens.sub }, transition]}>{matchLabel}</Animated.Text>
              {conflict ? (
                <Animated.View style={[styles.conflict, { backgroundColor: tokens.soft }, transition]}>
                  <Animated.Text style={[styles.conflictLabel, { color: tokens.danger }, transition]} numberOfLines={1}>
                    Ya no combina
                  </Animated.Text>
                </Animated.View>
              ) : null}
            </View>
          </View>
        </View>

        <Pressable
          onPress={() => onOpen(view)}
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel={`${title}, ${origin}, ${statusLabel}. ${conQue ? `${conQue}. ` : ''}${propio ? 'Ver el outfit' : 'Ver por qué combina'}`}
        />
        <Pressable
          onPress={() => onRemove(view)}
          accessibilityRole="button"
          accessibilityLabel={`Quitar de guardados: ${title}`}
          hitSlop={2}
          style={styles.heart}
        >
          <Ionicons name="heart" size={20} color={PAPER.heart} />
        </Pressable>
        {/* Oculto hasta que exista el flujo de compartir en historias (SHARE_READY). */}
        {SHARE_READY ? (
          <Pressable
            disabled
            accessibilityRole="button"
            accessibilityLabel={`Compartir ${title} en una historia, próximamente`}
            accessibilityState={{ disabled: true }}
            style={styles.share}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Path d={SHARE_ICON} fill="none" stroke={tokens.sub} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </Pressable>
        ) : null}
      </Animated.View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  card: { borderRadius: CARD_RADIUS, borderWidth: CARD_BORDER, overflow: 'hidden' },
  heart: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottom: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 4 },
  origin: { fontSize: 12, fontWeight: '700' },
  title: { fontSize: 16, lineHeight: 20, minHeight: 40, fontWeight: '600', marginTop: 2 },
  matchRow: { height: 44, justifyContent: 'center' },
  match: { fontSize: 13, fontWeight: '700' },
  conflict: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, marginTop: 3 },
  conflictLabel: { fontSize: 11, fontWeight: '700' },
  share: { position: 'absolute', right: 4, bottom: 4, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: 0.45 },
});
