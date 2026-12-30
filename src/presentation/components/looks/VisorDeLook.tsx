import { Ionicons } from '@expo/vector-icons';
import { Image, type ImageSource } from 'expo-image';
import type { ComponentProps } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { darkPalette, ON_PHOTO, PHOTO_SCRIM, PHOTO_VIEWER_BACKGROUND } from '../../../core/theme/palettes';
import type { LookReferente } from '../../../domain/entities/Referente';
import { abrirEnlace } from '../../utils/abrirEnlace';

interface Foto {
  source: ImageSource | number;
  /** La que ya se vio en la tarjeta, si `source` es una más grande: se ve mientras llega y queda si no carga. */
  mientras?: ImageSource;
  etiqueta: string;
  look: LookReferente | null;
  soloEnDisco?: boolean;
}

interface Props {
  /** null = cerrado. `look` es solo de las de la web: son las únicas con página de origen y las que se pueden ocultar. */
  foto: Foto | null;
  onCerrar: () => void;
  onBorrar?: () => void; // la web no tiene otra forma de borrar una foto propia
  onOcultar?: (look: LookReferente) => void; // hace falta si hay `look`
}

/** Un look a pantalla completa, sin recortar. En los de la web, los botones van debajo de la foto: no le tapan los pies. */
export function VisorDeLook({ foto, onCerrar, onBorrar, onOcultar }: Props) {
  const insets = useSafeAreaInsets();
  const look = foto?.look ?? null;
  return (
    <Modal visible={foto !== null} animationType="fade" onRequestClose={onCerrar}>
      <View style={styles.screen}>
        {foto ? (
          <View style={look ? [styles.arribaDelPanel, { marginTop: insets.top }] : StyleSheet.absoluteFill}>
            {foto.mientras ? <Image source={foto.mientras} contentFit="contain" cachePolicy="disk" style={StyleSheet.absoluteFill} /> : null}
            <Image
              source={foto.source}
              contentFit="contain"
              cachePolicy={look || foto.soloEnDisco ? 'disk' : 'memory-disk'} // las de la web pueden ser enormes
              transition={150}
              accessibilityLabel={foto.etiqueta}
              style={StyleSheet.absoluteFill}
            />
          </View>
        ) : null}
        {look ? (
          <View style={[styles.panel, { paddingBottom: insets.bottom + 8 }]}>
            <Text style={styles.sitio} numberOfLines={1} maxFontSizeMultiplier={MAX_ESCALA}>
              {look.sitio}
            </Text>
            <Opcion
              icon="open-outline"
              texto="Ver original"
              rol="link"
              ayuda="Abre la página de donde salió la foto"
              destacada
              onPress={() => abrirEnlace(look.paginaUrl)}
            />
            <Opcion
              icon="eye-off-outline"
              texto="No es esta persona / No me gusta"
              rol="button"
              ayuda="Saca la foto de tus looks"
              onPress={() => onOcultar?.(look)}
            />
          </View>
        ) : null}
        <View style={[styles.botones, { top: insets.top + 8 }]}>
          {onBorrar ? <Boton icon="trash-outline" etiqueta="Borrar foto" onPress={onBorrar} /> : null}
          <Boton icon="close" etiqueta="Cerrar foto" onPress={onCerrar} />
        </View>
      </View>
    </Modal>
  );
}

type Icono = ComponentProps<typeof Ionicons>['name'];

function Boton({ icon, etiqueta, onPress }: { icon: Icono; etiqueta: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={etiqueta} style={({ pressed }) => [styles.boton, pressed && styles.pressed]}>
      <Ionicons name={icon} size={26} color={ON_PHOTO} />
    </Pressable>
  );
}

interface OpcionProps {
  icon: Icono;
  texto: string;
  rol: 'link' | 'button';
  ayuda: string;
  destacada?: boolean;
  onPress: () => void;
}

/** Un botón a todo el ancho. Con letra grande el texto baja de renglón y el botón crece. */
function Opcion({ icon, texto, rol, ayuda, destacada = false, onPress }: OpcionProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={rol}
      accessibilityHint={ayuda}
      style={({ pressed }) => [styles.opcion, destacada && styles.destacada, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={20} color={ON_PHOTO} />
      <Text style={styles.opcionTexto} maxFontSizeMultiplier={MAX_ESCALA}>
        {texto}
      </Text>
    </Pressable>
  );
}

const MAX_ESCALA = 2; // más grande le dejaría muy poco lugar a la foto en un iPhone chico

// Oscuro en los dos modos: no depende del tema.
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PHOTO_VIEWER_BACKGROUND },
  arribaDelPanel: { flex: 1 },
  botones: { position: 'absolute', right: 12, flexDirection: 'row', gap: 8 },
  boton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: PHOTO_SCRIM },
  panel: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 10, gap: 4 },
  sitio: { fontSize: 13, color: darkPalette.textMuted, textAlign: 'center', marginBottom: 4 },
  opcion: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  destacada: { backgroundColor: darkPalette.soft },
  opcionTexto: { flexShrink: 1, fontSize: 16, fontWeight: '600', color: ON_PHOTO, textAlign: 'center' },
  pressed: { opacity: 0.7 },
});
