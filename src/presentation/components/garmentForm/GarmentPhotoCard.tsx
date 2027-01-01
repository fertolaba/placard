import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { Orientacion } from '../../../domain/services/orientacion';
import type { PhotoSource } from '../../hooks/usePhotoPicker';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { encajarFoto } from '../armar/encajarFoto';
import { CheckerboardBackground } from '../CheckerboardBackground';
import { anchoDelContenido } from '../ficha/medidasDeLaFicha';
import { ScanLine } from './AnalyzingEffects';
import { ANCHO_DE_LOS_BOTONES, BotonesDeFoto } from './BotonesDeFoto';

export const PHOTO_HEIGHT = 244;
const MENU_FONT_SCALE = 1.5; // con más, el menú no entraría en el alto de la foto

interface Props {
  foto: FotoProps | null;
  transparent: boolean; // la foto no tiene fondo: va sobre cuadros
  analyzing: boolean;
  disabled: boolean;
  onPick: (source: PhotoSource) => void;
  onEspejar: () => void;
  onGirar: () => void;
}

/** La foto de una prenda nueva, siempre entera, con los botones para cambiarla, espejarla y girarla. */
export function GarmentPhotoCard({ foto, transparent, analyzing, disabled, onPick, onEspejar, onGirar }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const ancho = anchoDelContenido(useWindowDimensions().width);
  const [menuOpen, setMenuOpen] = useState(false);
  const openMenu = () => setMenuOpen(true);
  const showMenu = menuOpen && !analyzing && !disabled;

  return (
    <View style={[styles.card, foto ? styles.cardWithPhoto : null]}>
      {transparent ? <CheckerboardBackground /> : null}
      {foto ? (
        <Foto {...foto} ancho={ancho} />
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
      {foto && !analyzing && !showMenu ? (
        <>
          <Pressable
            onPress={openMenu}
            disabled={disabled}
            accessibilityRole="button"
            style={[styles.changeArea, { maxWidth: ancho - ANCHO_DE_LOS_BOTONES - 8 }]}
          >
            <View style={styles.change}>
              <Ionicons name="camera-outline" size={16} color={colors.link} />
              <Text style={styles.changeLabel} numberOfLines={1} maxFontSizeMultiplier={1.4}>
                Cambiar foto
              </Text>
            </View>
          </Pressable>
          <BotonesDeFoto disabled={disabled} onEspejar={onEspejar} onGirar={onGirar} />
        </>
      ) : null}
      {showMenu ? <PhotoMenu onPick={onPick} onClose={() => setMenuOpen(false)} /> : null}
    </View>
  );
}

interface FotoProps {
  uri: string;
  orientacion: Orientacion;
}

function Foto({ uri, orientacion, ancho }: FotoProps & { ancho: number }) {
  // La de la foto que está a la vista: al elegir otra, la de antes se queda hasta que carga la nueva.
  const [proporcion, setProporcion] = useState<number>();
  const { transform } = encajarFoto(ancho, PHOTO_HEIGHT, proporcion, orientacion);
  return (
    // Se transforma esta vista y no la imagen, que se mide por su marco y girada se vería mal.
    <View collapsable={false} style={[StyleSheet.absoluteFill, { transform }]}>
      <Image
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        onLoad={({ source }) => {
          if (source.width > 0 && source.height > 0) setProporcion(source.width / source.height);
        }}
        accessible
        accessibilityLabel="Foto de la prenda"
      />
    </View>
  );
}

interface MenuProps extends Pick<Props, 'onPick'> {
  onClose: () => void;
}

/** Va dentro del cuadro y no en un Modal: en iOS la cámara no se puede abrir mientras un Modal se está cerrando. */
function PhotoMenu({ onPick, onClose }: MenuProps) {
  const styles = useStyles();
  const run = (action: () => void) => () => {
    onClose();
    action();
  };
  return (
    <View style={styles.menu}>
      <MenuOption icon="camera-outline" label="Cámara" onPress={run(() => onPick('camera'))} />
      <MenuOption icon="images-outline" label="Galería" onPress={run(() => onPick('library'))} />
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
  changeArea: { position: 'absolute', left: 4, bottom: 4, minHeight: 44, paddingHorizontal: 4, justifyContent: 'center' },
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
  changeLabel: { flexShrink: 1, fontSize: 14, fontWeight: '600', color: colors.link },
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
