import { StyleSheet, View } from 'react-native';
import type { BodyZone } from '../../../domain/entities/Garment';
import type { Orientacion } from '../../../domain/services/orientacion';
import { FotoFundida } from './FotoFundida';
import { MarcoDeLienzo } from './MarcoDeLienzo';
import { BORDE, MARGEN_VERTICAL } from './medidasDelLienzo';

export interface FotoEnLienzoProps {
  /** La guardada de la prenda, o una recién sacada que todavía no se guardó (con `photoRef` null). */
  foto: { photoRef: string | null; imageUri: string } | null; // null = sin foto: va la silueta con su color
  zona: BodyZone | null; // para la silueta; null = todavía no se eligió qué es
  colorHex: string | null;
  orientacion?: Orientacion; // cómo se ve respecto de su archivo; sin valor, tal cual
  ancho: number; // los del lienzo, que ya viene incluido
  alto: number;
}

/** Entre el borde del lienzo y la foto, de los cuatro lados. */
const MARGEN = BORDE + MARGEN_VERTICAL;

/** La foto grande de la ficha, fundida con el lienzo claro como en "Armá tu outfit". No responde al dedo ni la lee VoiceOver. */
export function FotoEnLienzo({ foto, zona, colorHex, orientacion, ancho, alto }: FotoEnLienzoProps) {
  return (
    <MarcoDeLienzo ancho={ancho} alto={alto}>
      <View style={styles.medio} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <FotoFundida
          // Sin guardar, a la foto la identifica su dirección: con el id de la prenda se mezclaría con la que tenía antes.
          foto={foto && { ...foto, id: foto.imageUri }}
          zona={zona}
          colorHex={colorHex}
          orientacion={orientacion}
          ancho={ancho - MARGEN * 2}
          alto={alto - MARGEN * 2}
          dejarLaAnterior
        />
      </View>
    </MarcoDeLienzo>
  );
}

const styles = StyleSheet.create({
  medio: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
