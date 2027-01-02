import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { ENCABEZADO } from './medidasDelMazo';

/** Al abrir Outfits asoma debajo del mazo: avisa que hay más, y tocarlo baja hasta la sección. */
export const EncabezadoDePorEstilo = memo(function EncabezadoDePorEstilo({ onTocar }: { onTocar: () => void }) {
  const { tokens, transition } = useOutfitsTheme();
  return (
    <View style={styles.encabezado}>
      <Animated.Text style={[styles.rotulo, { color: tokens.accent }, transition]} numberOfLines={1} maxFontSizeMultiplier={ENCABEZADO.tope}>
        Por estilo
      </Animated.Text>
      <Animated.Text
        style={[styles.titulo, { color: tokens.text }, transition]}
        accessibilityRole="header"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        maxFontSizeMultiplier={ENCABEZADO.tope}
      >
        ¿Cómo querés vestirte hoy?
      </Animated.Text>
      {/* Aparte y encima: si envolviera a los textos, VoiceOver perdería el encabezado. */}
      <Pressable onPress={onTocar} accessibilityRole="button" accessibilityLabel="Bajar hasta los estilos" style={StyleSheet.absoluteFill} />
    </View>
  );
});

const styles = StyleSheet.create({
  encabezado: {
    paddingVertical: ENCABEZADO.borde,
    gap: ENCABEZADO.entre,
    paddingLeft: 20,
    paddingRight: 72, // al abrir la pantalla, a su derecha está el botón luna/sol
  },
  rotulo: { fontSize: 15, lineHeight: ENCABEZADO.rotulo, fontWeight: '600' },
  titulo: { fontSize: 22, lineHeight: ENCABEZADO.titulo, fontWeight: '700' },
});
