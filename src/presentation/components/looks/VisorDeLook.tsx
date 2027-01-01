import { Image, type ImageSource } from 'expo-image';
import { Modal, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PHOTO_VIEWER_BACKGROUND } from '../../../core/theme/palettes';
import { useTapaAvisos } from '../../state/avisosDeTodaLaApp';
import { BotonSobreFoto } from './BotonSobreFoto';

interface Foto {
  source: ImageSource;
  /** La que ya se vio en la grilla, si `source` es una más grande: se ve mientras llega y queda si no carga. */
  mientras?: ImageSource;
  etiqueta: string;
}

interface Props {
  foto: Foto | null; // null = cerrado
  onCerrar: () => void;
}

/** Una de las fotos de "Elegir fotos" a pantalla completa, sin recortar. Los looks de la ficha se abren en su propia pantalla. */
export function VisorDeLook({ foto, onCerrar }: Props) {
  const insets = useSafeAreaInsets();
  useTapaAvisos(foto !== null);
  return (
    <Modal visible={foto !== null} animationType="fade" onRequestClose={onCerrar}>
      <View style={styles.screen}>
        {foto ? (
          <View style={StyleSheet.absoluteFill}>
            {foto.mientras ? <Image source={foto.mientras} contentFit="contain" cachePolicy="disk" style={StyleSheet.absoluteFill} /> : null}
            <Image
              source={foto.source}
              contentFit="contain"
              cachePolicy="disk" // las de la web pueden ser enormes
              transition={150}
              accessibilityLabel={foto.etiqueta}
              style={StyleSheet.absoluteFill}
            />
          </View>
        ) : null}
        <View style={[styles.cerrar, { top: insets.top + 8 }]}>
          <BotonSobreFoto icon="close" etiqueta="Cerrar foto" onPress={onCerrar} />
        </View>
      </View>
    </Modal>
  );
}

// Oscuro en los dos modos: no depende del tema.
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PHOTO_VIEWER_BACKGROUND },
  cerrar: { position: 'absolute', right: 12 },
});
