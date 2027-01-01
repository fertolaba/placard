import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeStyles } from '../../theme/makeStyles';
import { AIRE_ABAJO, AIRE_ARRIBA, ALTO_DEL_BOTON } from './medidasDelPie';

interface Props {
  error: string | null;
  label: string;
  hint?: string;
  disabled: boolean;
  onPress: () => void;
}

/** El botón fijo de abajo y, si algo salió mal, qué fue. */
export function FormFooter({ error, label, hint, disabled, onPress }: Props) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, AIRE_ABAJO) }]}>
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityHint={hint}
        accessibilityState={{ disabled }}
        style={({ pressed }) => [styles.button, disabled && styles.disabled, pressed && styles.pressed]}
      >
        <Text style={styles.label} maxFontSizeMultiplier={1.6}>
          {label}
        </Text>
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  footer: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingTop: AIRE_ARRIBA },
  error: { fontSize: 14, lineHeight: 19, color: colors.danger, marginBottom: 6 },
  button: {
    minHeight: ALTO_DEL_BOTON,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.7 },
  label: { fontSize: 17, fontWeight: '600', color: colors.onPrimary, textAlign: 'center' },
}));
