import type { ReactNode } from 'react';
import { Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { makeStyles } from '../../theme/makeStyles';

interface Props {
  label: string;
  detail?: string;
  selected: boolean;
  onPress: () => void;
  children?: ReactNode; // va arriba del nombre, por ejemplo una silueta
  style?: StyleProp<ViewStyle>;
}

/**
 * Tarjeta de opción única: contenido opcional, nombre y detalle.
 * Es un botón con estado y no un "radio": en iOS React Native lee ese rol en inglés, y varias opciones se pueden quitar.
 */
export function ChoiceCard({ label, detail, selected, onPress, children, style }: Props) {
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      accessibilityState={{ selected }}
      aria-pressed={selected} // react-native-web no lee accessibilityState
      style={[styles.card, children ? styles.cardWithContent : null, selected && styles.cardSelected, style]}
    >
      {children ? <View style={styles.content}>{children}</View> : null}
      <Text style={[styles.label, selected && styles.labelSelected]} maxFontSizeMultiplier={1.25}>
        {label}
      </Text>
      {detail ? (
        <Text style={styles.detail} maxFontSizeMultiplier={1.6}>
          {detail}
        </Text>
      ) : null}
    </Pressable>
  );
}

// Borde + padding: es fijo, así el borde de 2 no mueve el contenido. A los costados, lo máximo que deja entrar "Deportivo" de a tres en 320.
const INSET = 12;
const SIDE_INSET = 8;

const useStyles = makeStyles((colors) => ({
  card: {
    minHeight: 64,
    paddingVertical: INSET - 1,
    paddingHorizontal: SIDE_INSET - 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.swatchBorder,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  // Pegado arriba: si el texto de una vecina ocupa más líneas, los dibujos de la fila siguen a la misma altura.
  cardWithContent: { justifyContent: 'flex-start' },
  cardSelected: {
    paddingVertical: INSET - 2,
    paddingHorizontal: SIDE_INSET - 2,
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.primaryFill,
  },
  content: { marginBottom: 6 },
  label: { fontSize: 15, fontWeight: '600', color: colors.text, textAlign: 'center' },
  labelSelected: { color: colors.link },
  detail: { fontSize: 12, color: colors.textMuted, textAlign: 'center' },
}));
