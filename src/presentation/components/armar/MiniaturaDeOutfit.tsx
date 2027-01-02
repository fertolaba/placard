import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { CATEGORY_ZONE, type Garment } from '../../../domain/entities/Garment';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { AIRE_DE_MINIATURA, BORDE, cuadrosDeMiniatura, MARGEN_DE_MINIATURA } from './medidasDelLienzo';
import { PrendaEnLienzo } from './PrendaEnLienzo';

export interface MiniaturaDeOutfitProps {
  prendas: readonly Garment[]; // de una a tres, de arriba hacia abajo
  elegida: boolean; // la que se está viendo en grande
  ancho: number;
  alto: number;
  papel?: string; // por defecto, el del lienzo
}

/** Más grueso, no solo de otro color: se distingue igual sin ver el terracota. */
const BORDE_ELEGIDA = 3;

/** Una opción en chico, sobre el mismo lienzo claro. No responde al dedo ni la lee VoiceOver: de eso se ocupa quien la usa. */
export const MiniaturaDeOutfit = memo(function MiniaturaDeOutfit({ prendas, elegida, ancho, alto, papel }: MiniaturaDeOutfitProps) {
  const { tokens } = useOutfitsTheme();
  const { apiladas, cuadros } = cuadrosDeMiniatura(
    prendas.map(({ category }) => CATEGORY_ZONE[category]),
    ancho,
    alto,
  );
  const borde = elegida ? BORDE_ELEGIDA : BORDE;
  return (
    <View
      style={[
        styles.tarjeta,
        {
          width: ancho,
          height: alto,
          flexDirection: apiladas ? 'column' : 'row',
          backgroundColor: papel ?? tokens.lienzo,
          borderColor: elegida ? tokens.primary : tokens.lienzoLinea,
          borderWidth: borde,
          padding: MARGEN_DE_MINIATURA - borde, // lo que gana el borde lo pierde el margen: al elegirla nada se mueve
        },
      ]}
    >
      {prendas.map((garment, i) => (
        <PrendaEnLienzo key={garment.id} garment={garment} ancho={cuadros[i].ancho} alto={cuadros[i].alto} papel={papel} />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  tarjeta: { borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: AIRE_DE_MINIATURA, overflow: 'hidden' },
});
