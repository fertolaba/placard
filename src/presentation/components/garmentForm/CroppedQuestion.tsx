import { Pressable, Text, View } from 'react-native';
import { makeStyles } from '../../theme/makeStyles';

const MAX_FONT_SCALE = 1.6; // como las filas del resumen

interface Props {
  disabled: boolean;
  onAnswer: (cropped: boolean) => void;
}

/** Lo que una foto de la prenda extendida no deja saber. Va pegada debajo de la fila Tipo; no hace falta contestarla para guardar. */
export function CroppedQuestion({ disabled, onAnswer }: Props) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Text style={styles.question} accessibilityLiveRegion="polite" maxFontSizeMultiplier={MAX_FONT_SCALE}>
        ¿Es cropped?
      </Text>
      <View style={styles.answers}>
        <Answer label="Sí" accessibilityLabel="Sí, es cropped" disabled={disabled} onPress={() => onAnswer(true)} />
        <Answer label="No" accessibilityLabel="No es cropped" disabled={disabled} onPress={() => onAnswer(false)} />
      </View>
    </View>
  );
}

interface AnswerProps {
  label: string;
  accessibilityLabel: string;
  disabled: boolean;
  onPress: () => void;
}

/** Se toca en 44 de alto y se ve de 32. */
function Answer({ label, accessibilityLabel, disabled, onPress }: AnswerProps) {
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.answer, pressed && styles.pressed]}
    >
      <View style={styles.pill}>
        <Text style={styles.label} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  // El texto arranca donde "Tipo". En 320 entra en un renglón; con la letra más grande, los botones pasan al de abajo.
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, paddingLeft: 44, paddingRight: 14 },
  question: { fontSize: 15, color: colors.text },
  answers: { flexDirection: 'row', gap: 8, marginLeft: 'auto' },
  answer: { minWidth: 50, minHeight: 44, justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  pill: { minHeight: 32, paddingHorizontal: 12, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryFill },
  label: { fontSize: 15, fontWeight: '600', color: colors.link },
}));
