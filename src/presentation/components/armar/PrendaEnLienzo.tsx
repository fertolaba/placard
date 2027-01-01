import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { CATEGORY_ZONE, type Garment } from '../../../domain/entities/Garment';
import { FotoFundida } from './FotoFundida';
import { SinCalzado } from './SinCalzado';

export interface PrendaEnLienzoProps {
  garment: Garment | null; // null = "Sin calzado"
  ancho: number;
  alto: number;
}

/** Una prenda sobre el lienzo claro, entera y sin estirar. No responde al dedo ni la lee VoiceOver: de eso se ocupa la fila. */
export const PrendaEnLienzo = memo(function PrendaEnLienzo({ garment, ancho, alto }: PrendaEnLienzoProps) {
  return (
    <View
      style={[styles.cuadro, { width: ancho, height: alto }]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {garment === null ? (
        <SinCalzado ancho={ancho} alto={alto} />
      ) : (
        <FotoFundida foto={garment} zona={CATEGORY_ZONE[garment.category]} colorHex={garment.colorHex} ancho={ancho} alto={alto} />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  cuadro: { alignItems: 'center', justifyContent: 'center' },
});
