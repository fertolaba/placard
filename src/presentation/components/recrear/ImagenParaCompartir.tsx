import type { ReactNode, Ref } from 'react';
import { StyleSheet, Text, View, type ViewInstance } from 'react-native';
import { lightPalette } from '../../../core/theme/palettes';
import type { PrendaRecreada } from '../../../domain/entities/LookRecreado';
import { DosMitades } from './DosMitades';

/** 4:5, la proporción de una publicación: en un iPhone 3x sale de 1080×1350. */
export const MEDIDAS_DE_IMAGEN = { ancho: 360, alto: 450 };
const MARGEN = 12;
const ALTO_DEL_PIE = 36;

interface Props {
  foto: ReactNode; // llena su mitad y va sin fundido, para no capturarla a medio aparecer
  nombre: string;
  prendas: readonly PrendaRecreada[];
  ref?: Ref<ViewInstance>; // lo que se captura
  onPreparada?: () => void; // ya se ve toda la ropa: falta solo que esté la foto
}

/**
 * La imagen que se comparte. Usa siempre los colores de día: sale de la app y se ve en un chat o en una historia, donde el modo
 * del teléfono de quien la hizo no significa nada, y el crema es el color con el que se reconoce a Pilchapp.
 */
export function ImagenParaCompartir({ foto, nombre, prendas, ref, onPreparada }: Props) {
  return (
    // Sin collapsable={false}, Android puede sacar esta vista del árbol y no habría qué capturar.
    <View ref={ref} collapsable={false} style={styles.tarjeta}>
      <DosMitades
        foto={foto}
        nombre={nombre}
        prendas={prendas}
        alto={MEDIDAS_DE_IMAGEN.alto - MARGEN - ALTO_DEL_PIE}
        onPreparada={onPreparada}
        paraImagen
      />
      <View style={styles.pie}>
        <Text style={styles.marca} allowFontScaling={false}>
          Pilchapp
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    width: MEDIDAS_DE_IMAGEN.ancho,
    height: MEDIDAS_DE_IMAGEN.alto,
    paddingTop: MARGEN,
    paddingHorizontal: MARGEN,
    backgroundColor: lightPalette.background,
  },
  pie: { height: ALTO_DEL_PIE, alignItems: 'center', justifyContent: 'center' },
  marca: { fontSize: 13, fontWeight: '700', color: lightPalette.link },
});
