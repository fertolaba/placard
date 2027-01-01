import { Pressable, Text } from 'react-native';
import { makeStyles } from '../../theme/makeStyles';

/** Una acción de la ficha que es solo texto. */
export function TextAction({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
    >
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  action: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: 4 },
  label: { fontSize: 15, fontWeight: '600', color: colors.link },
  pressed: { opacity: 0.6 },
}));
