import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';

/** Arriba de una pantalla: "Atrás" y, a la derecha, lo que haga falta. */
export function BarraDeAtras({ onAtras, children }: { onAtras: () => void; children?: ReactNode }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.barra, { paddingTop: insets.top + 4 }]}>
      <Pressable
        onPress={onAtras}
        accessibilityRole="button"
        accessibilityLabel="Atrás"
        style={({ pressed }) => [styles.atras, pressed && styles.pressed]}
      >
        <Ionicons name="chevron-back" size={22} color={colors.link} />
        <Text style={styles.texto} maxFontSizeMultiplier={2}>
          Atrás
        </Text>
      </Pressable>
      {children}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  barra: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 },
  atras: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingRight: 8 },
  texto: { fontSize: 17, color: colors.link },
  pressed: { opacity: 0.7 },
}));
