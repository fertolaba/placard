import * as Haptics from 'expo-haptics';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { VersionDeLook } from '../../referentes/lugaresDeLooks';
import type { FotoParaElegir } from '../../referentes/seleccionDeFotos';
import { makeStyles } from '../../theme/makeStyles';
import { FotoEntera } from './FotoEntera';
import { LOOK_RADIUS } from './medidas';

interface Props {
  item: FotoParaElegir;
  numero: number; // en qué orden se eligió, desde 1; 0 = no está elegida
  etiqueta: string; // para VoiceOver: qué lugar ocupa
  ancho: number;
  alto: number;
  bloqueada: boolean; // se está armando la versión
  onTocar: (id: string, elegida: boolean) => void;
  onVer: (item: FotoParaElegir) => void;
  onCargada: (id: string, version: VersionDeLook) => void;
  onCaida: (id: string, version: VersionDeLook) => void;
}

/**
 * Una foto de la grilla de "Elegir fotos". Un toque la marca o la desmarca y, manteniéndola apretada, se ve grande. Memo:
 * pueden ser más de 60, y al tocar una se dibujan de nuevo solo las que cambian de número.
 */
export const FotoElegible = memo(function FotoElegible({ item, numero, etiqueta, ancho, alto, bloqueada, onTocar, onVer, onCargada, onCaida }: Props) {
  const styles = useStyles();
  const { foto, version, cargada } = item;
  const elegida = numero > 0;
  // Hasta que cargó puede salir de la grilla y correr a las que siguen: el dedo iría a otra. Si ya venía elegida, sí se saca.
  const quieta = bloqueada || (!cargada && !elegida);
  const mantenerApretada = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    onVer(item);
  };
  return (
    <Pressable
      onPress={() => onTocar(foto.id, elegida)}
      onLongPress={cargada ? mantenerApretada : undefined} // al soltar no cuenta como un toque: no la marca
      disabled={quieta}
      accessibilityRole="imagebutton"
      accessibilityLabel={elegida ? `${etiqueta}. Elegida, número ${numero}` : etiqueta}
      accessibilityHint={elegida ? 'La saca de tu elección' : 'La suma a tu elección'}
      accessibilityState={{ selected: elegida, busy: !cargada, disabled: quieta }}
      accessibilityActions={ACCIONES}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'ver' && cargada && !bloqueada) onVer(item);
      }}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <FotoEntera
        look={foto}
        version={version}
        conMiniatura
        onCargada={(cual) => onCargada(foto.id, cual)}
        onCaida={(cual) => onCaida(foto.id, cual)}
        style={[{ width: ancho, height: alto }, !cargada && styles.cargando]}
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
const NUMERO = 30;

const useStyles = makeStyles((colors) => ({
  pressed: { opacity: 0.7 },
  cargando: { opacity: 0.45 }, // se ve su miniatura, pero todavía no se puede elegir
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
