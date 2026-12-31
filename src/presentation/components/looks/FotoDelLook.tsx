import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import type { FuentesDeFoto } from '../../referentes/fotosDeLaFicha';
import { FondoDeFoto } from './FondoDeFoto';

const SIN_MARGEN = { top: 0, bottom: 0 };

interface Props {
  fuentes: FuentesDeFoto;
  aPantalla?: boolean; // si hay una imagen mejor que la de la tarjeta, va encima cuando llega
  margen?: { top: number; bottom: number }; // lo que tapan otras cosas: el fondo llega hasta el borde y la persona no
  sinFundido?: boolean; // para capturarla
  onCargada?: () => void;
  onFallo?: () => void;
}

/** Una foto ya elegida, con la persona entera. Llena a quien la contiene, que la nombra para VoiceOver. No se puede tocar. */
export function FotoDelLook({ fuentes, aPantalla = false, margen = SIN_MARGEN, sinFundido = false, onCargada, onFallo }: Props) {
  const quieta = useReducedMotion() || sinFundido;
  const { fondo, source, grande, pesada } = fuentes;
  const imagen = { contentFit: 'contain', cachePolicy: pesada ? 'disk' : 'memory-disk', style: [StyleSheet.absoluteFill, margen] } as const;
  return (
    <View style={[StyleSheet.absoluteFill, styles.cuadro]} pointerEvents="none">
      <FondoDeFoto source={fondo} sinFundido={quieta} />
      <Image {...imagen} source={source} transition={quieta ? 0 : 150} onDisplay={onCargada} onError={onFallo} />
      {/* Si no carga, queda la de abajo. */}
      {aPantalla && grande !== null ? <Image {...imagen} source={grande} transition={quieta ? 0 : 150} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ cuadro: { overflow: 'hidden' } });
