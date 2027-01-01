import { Image } from 'expo-image';
import { useState } from 'react';
import { PixelRatio, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { LookReferente } from '../../../domain/entities/Referente';
import { direccionDe, sirveEnElCuadro, type Medidas, type VersionDeLook } from '../../referentes/lugaresDeLooks';
import { makeStyles } from '../../theme/makeStyles';
import { FondoDeFoto } from './FondoDeFoto';
import { LOOK_HEIGHT, LOOK_RADIUS, LOOK_WIDTH } from './medidas';

/** El de la ficha: "Elegir fotos" decide con la misma medida, para que toda la que se elija después se vea en "Looks". */
const CUADRO = { ancho: LOOK_WIDTH, alto: LOOK_HEIGHT };

interface Foto {
  look: LookReferente;
  version: VersionDeLook;
  onCargada: (version: VersionDeLook, imagen: Medidas) => void; // `imagen`: lo que mide, en píxeles
  onCaida: (version: VersionDeLook) => void; // esa imagen no cargó, o cargó algo que no sirve
}

interface Props extends Foto {
  style: StyleProp<ViewStyle>; // las medidas
}

/**
 * Una foto de la web con la persona entera, sin recortar. Lo que sobra a los costados se rellena con la miniatura
 * desenfocada, que pesa poco y además llega antes que la foto.
 */
export function FotoEntera({ look, version, onCargada, onCaida, style }: Props) {
  const styles = useStyles();
  return (
    <View style={[styles.cuadro, style]}>
      <FondoDeFoto source={{ uri: look.miniatura }} />
      <FotoComprobada key={version} look={look} version={version} onCargada={onCargada} onCaida={onCaida} />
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
        const imagen = { ancho: width, alto: height };
        if (!sirveEnElCuadro(look, version, imagen, CUADRO, PixelRatio.get())) return onCaida(version);
        setSirve(true);
        onCargada(version, imagen);
      }}
      onError={() => onCaida(version)}
      style={[StyleSheet.absoluteFill, !sirve && oculta]}
    />
  );
}

const oculta = { opacity: 0 };

const useStyles = makeStyles((colors) => ({
  cuadro: { borderRadius: LOOK_RADIUS, overflow: 'hidden', backgroundColor: colors.surface },
}));
