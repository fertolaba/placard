import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { direccionDe } from '../../referentes/lugaresDeLooks';
import type { FotoParaElegir } from '../../referentes/seleccionDeFotos';
import { makeStyles } from '../../theme/makeStyles';
import { LOOK_RADIUS } from './medidas';

interface Props {
  item: FotoParaElegir;
  numero: number; // en qué orden se eligió, desde 1; 0 = no está elegida
  etiqueta: string; // para VoiceOver: qué lugar ocupa
  izquierda: number;
  arriba: number;
  ancho: number;
  alto: number; // con el ancho, la proporción de su foto
  bloqueada: boolean; // se está armando la versión
  onTocar: (id: string, elegida: boolean) => void;
  onVer: (item: FotoParaElegir) => void;
}

/**
 * Una foto de la grilla de "Elegir fotos", que ya se sabe que carga. Un toque la marca o la desmarca y, manteniéndola apretada,
 * se ve grande. Memo: pueden ser más de 60, y al tocar una se dibujan de nuevo solo las que cambian de número.
 */
export const FotoElegible = memo(function FotoElegible({ item, numero, etiqueta, izquierda, arriba, ancho, alto, bloqueada, onTocar, onVer }: Props) {
  const styles = useStyles();
  const reducedMotion = useReducedMotion();
  const { foto, version } = item;
  const elegida = numero > 0;
  const mantenerApretada = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    onVer(item);
  };
  return (
    <Pressable
      onPress={() => onTocar(foto.id, elegida)}
      onLongPress={mantenerApretada} // al soltar no cuenta como un toque: no la marca
      disabled={bloqueada}
      accessibilityRole="imagebutton"
      accessibilityLabel={elegida ? `${etiqueta}. Elegida, número ${numero}` : etiqueta}
      accessibilityHint={elegida ? 'La saca de tu elección' : 'La suma a tu elección'}
      accessibilityState={{ selected: elegida, disabled: bloqueada }}
      accessibilityActions={ACCIONES}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'ver' && !bloqueada) onVer(item);
      }}
      style={({ pressed }) => [styles.tarjeta, { left: izquierda, top: arriba, width: ancho, height: alto }, pressed && styles.pressed]}
    >
      <Image
        source={{ uri: direccionDe(foto, version) }}
        contentFit="cover" // la tarjeta tiene la proporción de la foto: la llena sin recortarla, salvo las que pasan el límite
        contentPosition={ENCUADRE}
        cachePolicy="disk" // las originales pueden ser enormes
        transition={reducedMotion ? 0 : FUNDIDO_MS}
        style={StyleSheet.absoluteFill}
      />
      {elegida ? (
        <View style={[StyleSheet.absoluteFill, styles.marco]} pointerEvents="none">
          <View style={styles.numero}>
            <Text style={styles.numeroTexto} maxFontSizeMultiplier={1.3}>
              {numero}
            </Text>
          </View>
        </View>
      ) : null}
    </Pressable>
  );
});

const ACCIONES = [{ name: 'ver', label: 'Ver la foto grande' }];
const FUNDIDO_MS = 200;
const ENCUADRE = { left: '50%', top: '20%' } as const; // de una muy alta se corta más de abajo que de arriba: ahí está la cabeza
const NUMERO = 30;

const useStyles = makeStyles((colors) => ({
  tarjeta: { position: 'absolute', borderRadius: LOOK_RADIUS, overflow: 'hidden', backgroundColor: colors.line }, // como los lugares vacíos
  pressed: { opacity: 0.7 },
  marco: { borderRadius: LOOK_RADIUS, borderWidth: 4, borderColor: colors.primary },
  // Con su propio borde, para que se distinga sobre cualquier foto.
  numero: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: NUMERO,
    height: NUMERO,
    borderRadius: NUMERO / 2,
    borderWidth: 2,
    borderColor: colors.onPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  numeroTexto: { fontSize: 15, fontWeight: '700', color: colors.onPrimary },
}));
