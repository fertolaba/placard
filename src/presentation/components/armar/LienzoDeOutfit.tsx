import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { FILAS, type Fila, type FilasDeRopa } from '../../../domain/services/armarOutfit';
import type { Armado } from '../../outfits/armado';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { FilaDePrendas } from './FilaDePrendas';
import { altosDeFilas, BORDE, MARGEN_VERTICAL } from './medidasDelLienzo';

interface Props {
  filas: FilasDeRopa;
  armado: Pick<Armado, 'eleccion' | 'fijas'>;
  mezclas: number;
  ancho: number;
  alto: number;
  onElegir: (fila: Fila, id: string | null) => void;
  onCandado: (fila: Fila) => void;
}

/** El lienzo claro, de día y de noche, con las tres filas como la ropa puesta. Liso y opaco: las fotos se funden con él. */
export const LienzoDeOutfit = memo(function LienzoDeOutfit({ filas, armado, mezclas, ancho, alto, onElegir, onCandado }: Props) {
  const { tokens } = useOutfitsTheme();
  const altos = altosDeFilas(alto);
  const adentro = ancho - BORDE * 2;
  return (
    <View style={[styles.lienzo, { width: ancho, height: alto, backgroundColor: tokens.lienzo, borderColor: tokens.lienzoLinea }]}>
      {FILAS.map((fila) => (
        <FilaDePrendas
          key={`${fila}-${adentro}`}
          fila={fila}
          opciones={filas[fila]}
          elegida={armado.eleccion[fila]}
          fija={armado.fijas.includes(fila)}
          mezclas={mezclas}
          ancho={adentro}
          alto={altos[fila]}
          onElegir={onElegir}
          onCandado={onCandado}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  lienzo: { borderRadius: 28, borderWidth: BORDE, paddingVertical: MARGEN_VERTICAL, overflow: 'hidden' },
});
