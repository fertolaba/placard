import { Pressable, StyleSheet } from 'react-native';
import { FotoCaida } from './FotoCaida';
import { LOOK_HEIGHT, LOOK_WIDTH } from './medidas';

/** No cargó ninguna foto de la web, casi siempre por falta de internet: ocupa el lugar de una y deja reintentar. */
export function LooksCaidosCard({ onReintentar }: { onReintentar: () => void }) {
  return (
    <Pressable
      onPress={onReintentar}
      accessibilityRole="button"
      accessibilityLabel="No pudimos cargar sus looks. Reintentar"
      style={({ pressed }) => [styles.tarjeta, pressed && styles.pressed]}
    >
      <FotoCaida mensaje="No pudimos cargar sus looks. Revisá tu internet." />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tarjeta: { width: LOOK_WIDTH, height: LOOK_HEIGHT },
  pressed: { opacity: 0.7 },
});
