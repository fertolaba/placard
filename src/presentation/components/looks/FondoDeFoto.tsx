import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import type { Fuente } from '../../referentes/fotosDeLaFicha';

const DESENFOQUE = 14;

/**
 * Lo que rodea a una foto que se muestra entera: ella misma, desenfocada. Alcanza con la miniatura. Quien lo usa tiene que
 * recortar lo que sobra (overflow: 'hidden').
 */
export function FondoDeFoto({ source, sinFundido = false }: { source: Fuente; sinFundido?: boolean }) {
  return (
    <View style={styles.fondo}>
      <Image source={source} contentFit="cover" blurRadius={DESENFOQUE} transition={sinFundido ? 0 : 150} style={StyleSheet.absoluteFill} />
    </View>
  );
}

const styles = StyleSheet.create({
  // Más grande que el cuadro, para que el borde del desenfoque quede afuera.
  fondo: { position: 'absolute', top: -DESENFOQUE, left: -DESENFOQUE, right: -DESENFOQUE, bottom: -DESENFOQUE, opacity: 0.6 },
});
