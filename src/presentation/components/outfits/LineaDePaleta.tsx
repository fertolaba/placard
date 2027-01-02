import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { contrastRatio } from '../../../core/utils/color';
import type { Garment } from '../../../domain/entities/Garment';
import { pesosDePaleta } from '../../../domain/services/outfitPalette';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { ALTO_PALETA } from './medidasDelMazo';

/** Con menos que esto, un blanco o un crema se pierde en el lienzo y lleva un borde. */
const CONTRASTE_MINIMO = 1.5;

/** Los colores del look en una línea: cada uno ocupa según cuánto pesa. */
export const LineaDePaleta = memo(function LineaDePaleta({ garments }: { garments: readonly Garment[] }) {
  const { tokens } = useOutfitsTheme();
  const colores = pesosDePaleta(garments);
  return (
    <View style={styles.linea}>
      {colores.map(({ name, hex, parte }, i) => (
        <View
          key={name}
          style={[
            styles.tramo,
            { flexGrow: parte, backgroundColor: hex },
            i === 0 && styles.primero,
            i === colores.length - 1 && styles.ultimo,
            contrastRatio(hex, tokens.lienzo) < CONTRASTE_MINIMO && { borderWidth: 1, borderColor: tokens.lienzoSub },
          ]}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  linea: { flexDirection: 'row', gap: 2, height: ALTO_PALETA },
  tramo: { flexBasis: 0, minWidth: 12, height: ALTO_PALETA },
  primero: { borderTopLeftRadius: ALTO_PALETA / 2, borderBottomLeftRadius: ALTO_PALETA / 2 },
  ultimo: { borderTopRightRadius: ALTO_PALETA / 2, borderBottomRightRadius: ALTO_PALETA / 2 },
});
