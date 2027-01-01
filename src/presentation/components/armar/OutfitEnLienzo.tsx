import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { FILAS, type Combinacion } from '../../../domain/services/armarOutfit';
import { MarcoDeLienzo } from './MarcoDeLienzo';
import { altosDeFilas, BORDE } from './medidasDelLienzo';
import { PrendaEnLienzo } from './PrendaEnLienzo';

export interface OutfitEnLienzoProps {
  combinacion: Combinacion; // sin calzado, las otras dos se reparten el alto
  ancho: number;
  alto: number;
}

const LADO = 16;
/** Entre una prenda y la otra: nunca se tocan. */
const AIRE = 8;

/** El lienzo claro de "Armá tu outfit" con un outfit quieto: las tres prendas como la ropa puesta. No responde al dedo ni lo lee VoiceOver. */
export const OutfitEnLienzo = memo(function OutfitEnLienzo({ combinacion, ancho, alto }: OutfitEnLienzoProps) {
  const altos = altosDeFilas(alto, combinacion.calzado !== null);
  return (
    <MarcoDeLienzo ancho={ancho} alto={alto}>
      {FILAS.map((fila) =>
        combinacion[fila] ? (
          <View key={fila} style={[styles.fila, { height: altos[fila] }]}>
            <PrendaEnLienzo garment={combinacion[fila]} ancho={ancho - (BORDE + LADO) * 2} alto={altos[fila] - AIRE} />
          </View>
        ) : null,
      )}
    </MarcoDeLienzo>
  );
});

const styles = StyleSheet.create({
  fila: { alignItems: 'center', justifyContent: 'center' },
});
