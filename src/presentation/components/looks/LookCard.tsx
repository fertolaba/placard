import * as Haptics from 'expo-haptics';
import { Image, type ImageContentPosition, type ImageSource } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';
import { ON_PHOTO } from '../../../core/theme/palettes';
import { makeStyles } from '../../theme/makeStyles';
import { EtiquetaSobreFoto, MAX_ESCALA_SOBRE_FOTO, textoSobreFoto } from './EtiquetaSobreFoto';
import { FotoCaida } from './FotoCaida';
import { LOOK_HEIGHT, LOOK_RADIUS, LOOK_WIDTH } from './medidas';

interface Props {
  source: ImageSource | number;
  encuadre: ImageContentPosition;
  etiqueta: string; // para VoiceOver
  subiendo?: boolean;
  onPress: () => void;
  onBorrar?: () => void; // solo las propias que ya se subieron
}

/** Una foto propia, o de las cargadas a mano, en el carrusel de looks. Al tocarla se ve entera; las propias se borran manteniéndolas apretadas. */
export function LookCard({ source, encuadre, etiqueta, subiendo = false, onPress, onBorrar }: Props) {
  const styles = useStyles();
  const [intento, setIntento] = useState(0);
  const [fallo, setFallo] = useState(false);

  const reintentar = () => {
    setFallo(false);
    setIntento((actual) => actual + 1);
  };
  const mantenerApretada = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    onBorrar?.();
  };
  // En la web mantener apretado abre el menú del navegador: ahí se borra desde la foto abierta.
  const seBorraApretando = onBorrar !== undefined && Platform.OS !== 'web';

  return (
    <Pressable
      onPress={fallo ? reintentar : onPress}
      onLongPress={seBorraApretando ? mantenerApretada : undefined}
      accessibilityRole="imagebutton"
      accessibilityLabel={fallo ? 'No se pudo cargar la foto. Reintentar' : etiqueta}
      accessibilityHint={seBorraApretando ? 'Mantenela apretada para borrarla' : undefined}
      accessibilityActions={onBorrar ? [{ name: 'borrar', label: 'Borrar foto' }] : undefined}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'borrar') onBorrar?.();
      }}
      accessibilityState={{ busy: subiendo }}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <Image
        key={intento}
        source={source}
        contentFit="cover"
        contentPosition={encuadre}
        cachePolicy="memory-disk"
        transition={150}
        onError={() => setFallo(true)}
        style={styles.foto}
      />
      {fallo ? <FotoCaida mensaje="No se pudo cargar." /> : null}
      {subiendo ? (
        <View style={styles.subiendo}>
          <EtiquetaSobreFoto>
            <ActivityIndicator size="small" color={ON_PHOTO} />
            <Text style={[textoSobreFoto, styles.subiendoTexto]} maxFontSizeMultiplier={MAX_ESCALA_SOBRE_FOTO}>
              Subiendo…
            </Text>
          </EtiquetaSobreFoto>
        </View>
      ) : null}
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  foto: { width: LOOK_WIDTH, height: LOOK_HEIGHT, borderRadius: LOOK_RADIUS, backgroundColor: colors.surface },
  pressed: { opacity: 0.7 },
  subiendo: { position: 'absolute', left: 8, right: 8, bottom: 8 },
  subiendoTexto: { marginLeft: 6 },
}));
