import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { BarraDeAvance } from './BarraDeAvance';
import { BotonDeTarea, type BotonDeTareaProps } from './BotonDeTarea';

interface Props {
  titulo: string;
  detalle: string;
  avance: { van: number; total: number } | null; // null = no está en marcha
  boton: BotonDeTareaProps | null; // null = no queda nada por hacer
}

/** Una tarjeta de Perfil para algo que la IA hace con lo que ya está cargado, de a uno y con su avance. */
export function TarjetaDeTarea({ titulo, detalle, avance, boton }: Props) {
  const { tokens, transition } = useOutfitsTheme();
  return (
    <Animated.View style={[styles.card, { backgroundColor: tokens.card, borderColor: tokens.cardBorder }, transition]}>
      <Animated.Text style={[styles.titulo, { color: tokens.text }, transition]} accessibilityRole="header" accessibilityLiveRegion="polite">
        {titulo}
      </Animated.Text>
      {avance ? (
        <View style={styles.avance}>
          <BarraDeAvance {...avance} />
        </View>
      ) : null}
      <Animated.Text style={[styles.detalle, { color: tokens.sub }, transition]}>{detalle}</Animated.Text>
      {boton ? (
        <View style={styles.boton}>
          <BotonDeTarea {...boton} />
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 10, borderRadius: 24, padding: 16, borderWidth: 1 },
  titulo: { fontSize: 17, fontWeight: '600' },
  avance: { marginTop: 10 },
  detalle: { fontSize: 14, lineHeight: 19, marginTop: 6 },
  boton: { marginTop: 14 },
});
