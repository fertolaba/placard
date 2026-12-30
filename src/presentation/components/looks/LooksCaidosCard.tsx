import { Pressable, StyleSheet } from 'react-native';
import { NO_PUDIMOS_CARGAR_LOOKS } from '../../referentes/mensajes';
import { FotoCaida } from './FotoCaida';
import { LOOK_HEIGHT, LOOK_WIDTH } from './medidas';

interface Props {
  revisarInternet: boolean; // casi siempre es eso cuando no carga ninguna; si falló la búsqueda, no
  onReintentar: () => void;
}

/** No se pudo mostrar ninguna foto de la web: ocupa el lugar de una y deja reintentar. */
export function LooksCaidosCard({ revisarInternet, onReintentar }: Props) {
  return (
    <Pressable
      onPress={onReintentar}
      accessibilityRole="button"
      accessibilityLabel={`${NO_PUDIMOS_CARGAR_LOOKS}. Reintentar`}
      style={({ pressed }) => [styles.tarjeta, pressed && styles.pressed]}
    >
      <FotoCaida mensaje={revisarInternet ? `${NO_PUDIMOS_CARGAR_LOOKS}. Revisá tu internet.` : NO_PUDIMOS_CARGAR_LOOKS} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tarjeta: { width: LOOK_WIDTH, height: LOOK_HEIGHT },
  pressed: { opacity: 0.7 },
});
