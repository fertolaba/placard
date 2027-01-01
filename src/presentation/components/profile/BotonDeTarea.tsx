import { Pressable, StyleSheet, Text } from 'react-native';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';

export interface BotonDeTareaProps {
  texto: string;
  onPress: () => void;
  secundario?: boolean; // sin relleno: cortar, o ver algo que ya está en marcha
  ocupado?: boolean; // ya se tocó: falta que termine
}

/** El botón de algo que lleva su tiempo. Al empezar y al cortar es el mismo: VoiceOver no pierde el lugar al tocarlo. */
export function BotonDeTarea({ texto, onPress, secundario = false, ocupado = false }: BotonDeTareaProps) {
  const { tokens } = useOutfitsTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={ocupado}
      accessibilityRole="button"
      accessibilityState={{ disabled: ocupado, busy: ocupado }}
      style={({ pressed }) => [
        styles.boton,
        secundario ? { borderColor: tokens.line } : { borderColor: tokens.primary, backgroundColor: tokens.primary },
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.texto, { color: secundario ? tokens.text : tokens.onPrimary }]}>{texto}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  boton: { minHeight: 44, paddingVertical: 8, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  texto: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
  pressed: { opacity: 0.7 },
});
