import { StyleSheet, Text, View } from 'react-native';
import type { PrendaDeFoto } from '../../../domain/entities/PrendaDeFoto';
import { makeStyles } from '../../theme/makeStyles';

/**
 * Una prenda de "Lleva puesto": su color y su nombre. Sin fondo ni borde, porque no se toca y no tiene que parecer un botón.
 * Con letra grande el nombre crece y sigue en otro renglón. Va dentro de una fila con flexWrap.
 */
export function EtiquetaDePrenda({ prenda }: { prenda: PrendaDeFoto }) {
  const styles = useStyles();
  return (
    // El color está solo en el punto: VoiceOver lo tiene que decir.
    <View style={styles.etiqueta} accessible accessibilityLabel={`${prenda.nombre}, ${prenda.color.name.toLowerCase()}`}>
      <View style={[styles.punto, { backgroundColor: prenda.color.hex }]} />
      <Text style={styles.nombre}>{prenda.nombre}</Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  etiqueta: { flexDirection: 'row', alignItems: 'center', gap: 7, maxWidth: '100%' },
  punto: { width: 14, height: 14, borderRadius: 7, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.swatchBorder },
  nombre: { flexShrink: 1, fontSize: 15, color: colors.text },
}));
