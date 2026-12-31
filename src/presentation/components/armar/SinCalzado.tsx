import { StyleSheet, Text, View } from 'react-native';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { Silhouette, zoneDimensions } from '../outfits/GarmentSilhouettes';

/** El dibujo se queda con esta parte del cuadro; el resto es para el texto, que con letra grande crece. */
const PARTE_DIBUJO = { ancho: 0.5, alto: 0.38 };
const PARTE_TEXTO = 0.52;

/** La opción "Sin calzado" de la fila de calzado: un zapato vacío, punteado, y el texto. */
export function SinCalzado({ ancho, alto }: { ancho: number; alto: number }) {
  const { tokens } = useOutfitsTheme();
  const base = zoneDimensions('pies', 1);
  const size = Math.min((ancho * PARTE_DIBUJO.ancho) / base.width, (alto * PARTE_DIBUJO.alto) / base.height);
  return (
    <View style={styles.cuadro}>
      <Silhouette zone="pies" color={null} size={size} dashColor={tokens.lienzoSub} />
      <Text
        style={[styles.texto, { color: tokens.lienzoSub, maxWidth: ancho, maxHeight: alto * PARTE_TEXTO }]}
        numberOfLines={2}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        maxFontSizeMultiplier={1.8}
      >
        Sin calzado
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cuadro: { alignItems: 'center', gap: 6 },
  texto: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
});
