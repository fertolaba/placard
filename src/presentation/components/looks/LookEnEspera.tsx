import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import type { usePulso } from '../../hooks/usePulso';
import { BUSCANDO_LOOKS } from '../../referentes/mensajes';
import { makeStyles } from '../../theme/makeStyles';
import { altoConSitio, LOOK_GAP, LOOK_HEIGHT, LOOK_RADIUS, LOOK_WIDTH } from './medidas';

interface Props {
  pulso: ReturnType<typeof usePulso>;
  conTexto?: boolean; // solo la primera: dice qué se está esperando
}

/** El lugar de una foto que todavía no llegó. El texto no pulsa: se tiene que poder leer. */
export function LookEnEspera({ pulso, conTexto = false }: Props) {
  const styles = useStyles();
  return (
    <View style={styles.lugar}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.tarjeta, pulso]} />
      {conTexto ? (
        <Text style={styles.texto} maxFontSizeMultiplier={2}>
          {BUSCANDO_LOOKS}
        </Text>
      ) : null}
    </View>
  );
}

/** El carrusel entero, para cuando ni la ficha está: ocupa lo mismo que va a ocupar. */
export function LooksEnEspera({ sidePadding, pulso }: { sidePadding: number; pulso: Props['pulso'] }) {
  const styles = useStyles();
  const { fontScale } = useWindowDimensions();
  return (
    <View style={[styles.fila, { height: altoConSitio(fontScale), marginHorizontal: -sidePadding, paddingHorizontal: sidePadding }]}>
      <LookEnEspera pulso={pulso} conTexto />
      <LookEnEspera pulso={pulso} />
      <LookEnEspera pulso={pulso} />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  lugar: { width: LOOK_WIDTH, height: LOOK_HEIGHT, flexShrink: 0, justifyContent: 'center' },
  tarjeta: { borderRadius: LOOK_RADIUS, backgroundColor: colors.line },
  texto: { fontSize: 15, fontWeight: '600', color: colors.text, textAlign: 'center', paddingHorizontal: 24 },
  fila: { flexDirection: 'row', alignItems: 'flex-start', gap: LOOK_GAP, overflow: 'hidden' },
}));
