import { StyleSheet, View } from 'react-native';
import { PreguntaSiNo } from './PreguntaSiNo';

const EN_VOZ = { si: 'Sí, es cropped', no: 'No es cropped' };

interface Props {
  disabled: boolean;
  onAnswer: (cropped: boolean) => void;
}

/** Lo que una foto de la prenda extendida no deja saber. Va pegada debajo de la fila Tipo. */
export function CroppedQuestion({ disabled, onAnswer }: Props) {
  return (
    <View style={styles.row}>
      <PreguntaSiNo pregunta="¿Es cropped?" enVoz={EN_VOZ} disabled={disabled} onAnswer={onAnswer} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingLeft: 44, paddingRight: 14 }, // el texto arranca donde "Tipo"
});
