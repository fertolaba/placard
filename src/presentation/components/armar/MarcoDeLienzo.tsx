import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { BORDE, MARGEN_VERTICAL } from './medidasDelLienzo';

/** El lienzo claro, igual de día y de noche. Liso y opaco: las fotos se funden con él. */
export function MarcoDeLienzo({ ancho, alto, children }: { ancho: number; alto: number; children: ReactNode }) {
  const { tokens } = useOutfitsTheme();
  return (
    <View style={[styles.lienzo, { width: ancho, height: alto, backgroundColor: tokens.lienzo, borderColor: tokens.lienzoLinea }]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  lienzo: { borderRadius: 28, borderWidth: BORDE, paddingVertical: MARGEN_VERTICAL, overflow: 'hidden' },
});
