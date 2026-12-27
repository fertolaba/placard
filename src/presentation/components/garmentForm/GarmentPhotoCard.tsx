import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { PhotoSource } from '../../hooks/usePhotoPicker';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { CheckerboardBackground } from '../CheckerboardBackground';
import { ScanLine } from './AnalyzingEffects';

export const PHOTO_HEIGHT = 244;
const MENU_FONT_SCALE = 1.5; // el menú de tres opciones ocupa justo el alto de la foto: con más, se cortaría

interface Props {
  uri: string | null;
  transparent: boolean; // la foto no tiene fondo: va sobre cuadros
  analyzing: boolean;
  disabled: boolean;
  onPick: (source: PhotoSource) => void;
  onRemoveBackground: (() => void) | null; // null = no se puede ofrecer
}

/** La foto de la prenda, siempre entera, con el botón para cambiarla. */
export function GarmentPhotoCard({ uri, transparent, analyzing, disabled, onPick, onRemoveBackground }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const openMenu = () => setMenuOpen(true);
  const showMenu = menuOpen && !analyzing && !disabled;

  return (
    <View style={[styles.card, uri ? styles.cardWithPhoto : null]}>
      {transparent ? <CheckerboardBackground /> : null}
      {uri ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="contain" accessible accessibilityLabel="Foto de la prenda" />
      ) : showMenu ? null : (
        <Pressable onPress={openMenu} disabled={disabled} accessibilityRole="button" accessibilityLabel="Agregar foto" style={styles.empty}>
          <Ionicons name="camera-outline" size={40} color={colors.link} />
          <Text style={styles.emptyTitle} maxFontSizeMultiplier={1.8}>
            Agregar foto
          </Text>
          <Text style={styles.emptyDetail} maxFontSizeMultiplier={1.8}>
            Encuadrá la prenda entera · es opcional
          </Text>
        </Pressable>
      )}
      {analyzing ? <ScanLine height={PHOTO_HEIGHT} /> : null}
      {uri && !analyzing && !showMenu ? (
        <Pressable onPress={openMenu} disabled={disabled} accessibilityRole="button" style={styles.changeArea}>
          <View style={styles.change}>
            <Ionicons name="camera-outline" size={16} color={colors.link} />
            <Text style={styles.changeLabel} maxFontSizeMultiplier={1.4}>
              Cambiar foto
            </Text>
          </View>
        </Pressable>
      ) : null}
      {showMenu ? <PhotoMenu onPick={onPick} onRemoveBackground={onRemoveBackground} onClose={() => setMenuOpen(false)} /> : null}
    </View>
  );
}

interface MenuProps extends Pick<Props, 'onPick' | 'onRemoveBackground'> {
  onClose: () => void;
}

/** Va dentro del cuadro y no en un Modal: en iOS la cámara no se puede abrir mientras un Modal se está cerrando. */
function PhotoMenu({ onPick, onRemoveBackground, onClose }: MenuProps) {
  const styles = useStyles();
  const run = (action: () => void) => () => {
    onClose();
    action();
  };
  return (
    <View style={styles.menu}>
      <MenuOption icon="camera-outline" label="Cámara" onPress={run(() => onPick('camera'))} />
      <MenuOption icon="images-outline" label="Galería" onPress={run(() => onPick('library'))} />
      {onRemoveBackground ? <MenuOption icon="cut-outline" label="Quitar fondo" onPress={run(onRemoveBackground)} /> : null}
      <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Cancelar el cambio de foto" style={styles.menuCancel}>
        <Text style={styles.menuCancelLabel} maxFontSizeMultiplier={MENU_FONT_SCALE}>
          Cancelar
        </Text>
      </Pressable>
    </View>
  );
}

function MenuOption({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
      <Ionicons name={icon} size={20} color={colors.link} />
      <Text style={styles.optionLabel} maxFontSizeMultiplier={MENU_FONT_SCALE}>
        {label}
      </Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { height: PHOTO_HEIGHT, borderRadius: 24, overflow: 'hidden', backgroundColor: colors.surface },
  cardWithPhoto: { backgroundColor: colors.photoCell },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 16 },
  emptyTitle: { fontSize: 17, fontWeight: '600', color: colors.link },
  emptyDetail: { fontSize: 13, color: colors.textMuted, textAlign: 'center' },
  changeArea: { position: 'absolute', right: 8, bottom: 4, minHeight: 44, paddingHorizontal: 4, justifyContent: 'center' },
  change: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    backgroundColor: colors.primaryFill,
    borderWidth: 1,
    borderColor: colors.line,
  },
  changeLabel: { fontSize: 14, fontWeight: '600', color: colors.link },
  menu: { ...StyleSheet.absoluteFill, padding: 16, gap: 8, justifyContent: 'center', backgroundColor: colors.surface },
  option: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    backgroundColor: colors.primaryFill,
  },
  pressed: { opacity: 0.6 },
  optionLabel: { fontSize: 16, fontWeight: '600', color: colors.link },
  menuCancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  menuCancelLabel: { fontSize: 15, color: colors.textMuted },
}));
