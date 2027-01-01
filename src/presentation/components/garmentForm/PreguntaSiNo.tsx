import { Pressable, Text, View } from 'react-native';
import { makeStyles } from '../../theme/makeStyles';

const MAX_FONT_SCALE = 1.6; // como las filas del resumen

interface Props {
  pregunta: string;
  larga?: boolean; // no entra en un renglón: se parte al lado de los botones, en lugar de mandarlos abajo
  enVoz: { si: string; no: string }; // qué hace cada botón
  disabled: boolean;
  onAnswer: (si: boolean) => void;
}

/** Una pregunta de la ficha que se contesta ahí mismo. No hace falta contestarla para guardar. */
export function PreguntaSiNo({ pregunta, larga = false, enVoz, disabled, onAnswer }: Props) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Text style={[styles.question, larga && styles.larga]} accessibilityLiveRegion="polite" maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {pregunta}
      </Text>
      <View style={styles.answers}>
        <Answer label="Sí" accessibilityLabel={enVoz.si} disabled={disabled} onPress={() => onAnswer(true)} />
        <Answer label="No" accessibilityLabel={enVoz.no} disabled={disabled} onPress={() => onAnswer(false)} />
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
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.answer, disabled && styles.disabled, pressed && styles.pressed]}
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
  // Una corta entra en un renglón en 320; con la letra más grande, los botones pasan al de abajo.
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8 },
  question: { fontSize: 15, color: colors.text },
  larga: { flex: 1 },
  answers: { flexDirection: 'row', gap: 8, marginLeft: 'auto' },
  answer: { minWidth: 50, minHeight: 44, justifyContent: 'center' },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.6 },
  pill: { minHeight: 32, paddingHorizontal: 12, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryFill },
  label: { fontSize: 15, fontWeight: '600', color: colors.link },
}));
