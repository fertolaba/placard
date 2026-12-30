import { Image } from 'expo-image';
import { useState } from 'react';
import { PixelRatio, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { LookReferente } from '../../../domain/entities/Referente';
import { direccionDe, sirveEnElCuadro, type VersionDeLook } from '../../referentes/lugaresDeLooks';
import { makeStyles } from '../../theme/makeStyles';
import { LOOK_HEIGHT, LOOK_RADIUS, LOOK_WIDTH } from './medidas';

/** El de la ficha: "Elegir fotos" decide con la misma medida, para que toda la que se elija después se vea en "Looks". */
const CUADRO = { ancho: LOOK_WIDTH, alto: LOOK_HEIGHT };
const DESENFOQUE = 14;

interface Foto {
  look: LookReferente;
  version: VersionDeLook;
  onCargada: (version: VersionDeLook) => void;
  onCaida: (version: VersionDeLook) => void; // esa imagen no cargó, o cargó algo que no sirve
}

interface Props extends Foto {
  conMiniatura?: boolean; // mientras llega la foto se ve la miniatura entera, no solo el fondo
  style: StyleProp<ViewStyle>; // las medidas
}

/**
 * Una foto de la web con la persona entera, sin recortar. Lo que sobra a los costados se rellena con la miniatura
 * desenfocada, que pesa poco y además llega antes que la foto.
 */
export function FotoEntera({ look, version, onCargada, onCaida, conMiniatura = false, style }: Props) {
  const styles = useStyles();
  const [seVe, setSeVe] = useState(false);
  return (
    <View style={[styles.cuadro, style]}>
      <View style={styles.fondo}>
        <Image source={{ uri: look.miniatura }} contentFit="cover" blurRadius={DESENFOQUE} transition={150} style={StyleSheet.absoluteFill} />
      </View>
      {conMiniatura && !seVe ? <Image source={{ uri: look.miniatura }} contentFit="contain" style={StyleSheet.absoluteFill} /> : null}
      <FotoComprobada
        key={version}
        look={look}
        version={version}
        onCargada={(cual) => {
          setSeVe(true);
          onCargada(cual);
        }}
        onCaida={onCaida}
      />
    </View>
  );
}

/** Solo la imagen. Hasta saber si sirve no se ve: un ícono o un "no disponible" no llegan a aparecer. */
export function FotoComprobada({ look, version, onCargada, onCaida }: Foto) {
  const [sirve, setSirve] = useState(false);
  return (
    // Solo en disco: las originales pueden ser enormes y en memoria pesarían de más.
    <Image
      source={{ uri: direccionDe(look, version) }}
      contentFit="contain"
      cachePolicy="disk"
      onLoad={({ source: { width, height } }) => {
        if (!sirveEnElCuadro(look, version, { ancho: width, alto: height }, CUADRO, PixelRatio.get())) return onCaida(version);
        setSirve(true);
        onCargada(version);
      }}
      onError={() => onCaida(version)}
      style={[StyleSheet.absoluteFill, !sirve && oculta]}
    />
  );
}

const oculta = { opacity: 0 };

const useStyles = makeStyles((colors) => ({
  cuadro: { borderRadius: LOOK_RADIUS, overflow: 'hidden', backgroundColor: colors.surface },
  // Más grande que el cuadro, para que el borde del desenfoque quede afuera.
  fondo: { position: 'absolute', top: -DESENFOQUE, left: -DESENFOQUE, right: -DESENFOQUE, bottom: -DESENFOQUE, opacity: 0.6 },
}));
