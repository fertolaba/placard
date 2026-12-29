import { Image } from 'expo-image';
import { useState } from 'react';
import { PixelRatio, Pressable, StyleSheet, Text, View } from 'react-native';
import type { LookReferente } from '../../../domain/entities/Referente';
import { sirveEnElCuadro, type VersionDeLook } from '../../referentes/lugaresDeLooks';
import { makeStyles } from '../../theme/makeStyles';
import { LOOK_HEIGHT, LOOK_RADIUS, LOOK_WIDTH, SITIO } from './medidas';

const CUADRO = { ancho: LOOK_WIDTH, alto: LOOK_HEIGHT };
const DESENFOQUE = 14;

interface Props {
  look: LookReferente;
  version: VersionDeLook;
  etiqueta: string; // para VoiceOver
  onPress: () => void;
  onCaida: (version: VersionDeLook) => void; // esa imagen no cargó, o cargó algo que no sirve
}

/**
 * Un look de la web: la persona entera, sin recortar, y debajo el sitio de donde salió. Lo que sobra a los costados se
 * rellena con la miniatura desenfocada, que pesa poco y además llega antes que la foto.
 */
export function LookWebCard({ look, version, etiqueta, onPress, onCaida }: Props) {
  const styles = useStyles();
  const [cargada, setCargada] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      disabled={!cargada}
      accessibilityRole="imagebutton"
      accessibilityLabel={etiqueta}
      accessibilityState={{ busy: !cargada, disabled: !cargada }}
      style={({ pressed }) => [styles.tarjeta, pressed && styles.pressed]}
    >
      <View style={styles.cuadro}>
        <View style={styles.fondo}>
          <Image source={{ uri: look.miniatura }} contentFit="cover" blurRadius={DESENFOQUE} transition={150} style={StyleSheet.absoluteFill} />
        </View>
        {/* Solo en disco: las originales pueden ser enormes y en memoria pesarían de más. */}
        <Image
          key={version}
          source={{ uri: version === 'original' ? look.url : look.miniatura }}
          contentFit="contain"
          cachePolicy="disk"
          onLoad={({ source: { width, height } }) => {
            if (sirveEnElCuadro(version, { ancho: width, alto: height }, CUADRO, PixelRatio.get())) setCargada(true);
            else onCaida(version);
          }}
          onError={() => onCaida(version)}
          style={[StyleSheet.absoluteFill, !cargada && styles.oculta]} // hasta saber si sirve no se ve: un ícono no llega a aparecer
        />
      </View>
      <Text style={styles.sitio} numberOfLines={1} maxFontSizeMultiplier={SITIO.maxEscala}>
        {look.sitio}
      </Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  tarjeta: { width: LOOK_WIDTH },
  cuadro: { height: LOOK_HEIGHT, borderRadius: LOOK_RADIUS, overflow: 'hidden', backgroundColor: colors.surface },
  // Más grande que el cuadro, para que el borde del desenfoque quede afuera.
  fondo: { position: 'absolute', top: -DESENFOQUE, left: -DESENFOQUE, right: -DESENFOQUE, bottom: -DESENFOQUE, opacity: 0.6 },
  oculta: { opacity: 0 },
  sitio: { marginTop: SITIO.margen, fontSize: SITIO.letra, lineHeight: SITIO.renglon, color: colors.textMuted },
  pressed: { opacity: 0.7 },
}));
