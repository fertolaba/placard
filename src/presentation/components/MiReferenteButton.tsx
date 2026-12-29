import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet } from 'react-native';

interface Props {
  nombre: string;
  agregado: boolean;
  color: string;
  onPress: () => void;
}

/** Arriba a la derecha en las fichas del buscador, donde las demás tienen el marcador: "+" para sumarla a "mis referentes", tilde si ya está. */
export function MiReferenteButton({ nombre, agregado, color, onPress }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={agregado ? `Quitar a ${nombre} de mis referentes` : `Agregar a ${nombre} a mis referentes`}
      accessibilityState={{ selected: agregado }}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Ionicons name={agregado ? 'checkmark' : 'add'} size={28} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
