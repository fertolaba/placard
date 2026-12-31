import { StyleSheet, Text, View } from 'react-native';
import type { Parecido } from '../../../domain/entities/LookRecreado';
import { ETIQUETA_DE_PARECIDO } from '../../referentes/textosDeRecrear';
import { makeStyles } from '../../theme/makeStyles';

/** Cuánto se parece tu prenda a la de la foto. De más a menos: verde, neutra y solo con borde. */
export function EtiquetaDeParecido({ parecido }: { parecido: Parecido }) {
  const styles = useStyles();
  const { fondo, texto } = {
    'casi-igual': { fondo: styles.casiIgual, texto: styles.casiIgualTexto },
    parecida: { fondo: styles.parecida, texto: styles.parecidaTexto },
    reemplazo: { fondo: styles.reemplazo, texto: styles.reemplazoTexto },
  }[parecido];
  return (
    // La fila de afuera se puede estirar; la píldora mide siempre lo que su texto, esté en una fila o debajo del nombre.
    <View style={styles.fila}>
      <View style={[styles.etiqueta, fondo]}>
        {/* Hasta el doble: es una palabra sola, y más grande le sacaría el lugar al nombre de la prenda. */}
        <Text style={[styles.texto, texto]} maxFontSizeMultiplier={2}>
          {ETIQUETA_DE_PARECIDO[parecido]}
        </Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  fila: { flexDirection: 'row', alignItems: 'center' },
  etiqueta: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  texto: { fontSize: 12, fontWeight: '600' },
  casiIgual: { backgroundColor: colors.successSoft, borderColor: colors.successSoft },
  casiIgualTexto: { color: colors.successText },
  parecida: { backgroundColor: colors.soft, borderColor: colors.soft },
  parecidaTexto: { color: colors.chipFg },
  reemplazo: { borderColor: colors.line },
  reemplazoTexto: { color: colors.textMuted },
}));
