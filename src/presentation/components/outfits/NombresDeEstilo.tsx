import { memo, useCallback, useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Animated from 'react-native-reanimated';
import type { StyleId } from '../../../domain/entities/StyleReference';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { textoDelEstilo } from '../../outfits/porEstilo';
import type { StyleCoverage } from '../../outfits/styleVariants';
import { NOMBRE, TOPE } from './medidasDePorEstilo';

const AL_COSTADO = 20;

interface Props {
  coverages: readonly StyleCoverage[];
  elegido: StyleId;
  onElegir: (id: StyleId) => void;
}

/** Los estilos por su nombre, en una fila que se desliza. El elegido lleva debajo los colores de su paleta. */
export const NombresDeEstilo = memo(function NombresDeEstilo({ coverages, elegido, onElegir }: Props) {
  const { tokens, transition, reducedMotion } = useOutfitsTheme();
  const fila = useRef<ScrollViewInstance>(null);
  const ancho = useRef(0);
  const medidas = useRef(new Map<StyleId, { x: number; width: number }>());

  /** Deja el elegido en el medio, así se ve entero y se nota que hay otros a los costados. */
  const acomodar = useCallback((cual: StyleId, animated: boolean) => {
    const medida = medidas.current.get(cual);
    if (!medida || ancho.current === 0) return; // todavía no se midió: lo acomoda su onLayout
    fila.current?.scrollTo({ x: Math.max(0, medida.x + medida.width / 2 - ancho.current / 2), animated });
  }, []);
  // También sirve cuando Inspiración abre la pantalla con un estilo que está fuera de la vista.
  useEffect(() => acomodar(elegido, !reducedMotion), [acomodar, elegido, reducedMotion]);

  return (
    <ScrollView
      ref={fila}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.contenido}
      onLayout={({ nativeEvent }) => {
        ancho.current = nativeEvent.layout.width;
        acomodar(elegido, false);
      }}
    >
      {coverages.map((coverage) => {
        const { id, name, palette } = coverage.reference;
        const esEl = id === elegido;
        const cuantos = textoDelEstilo(coverage);
        return (
          <Pressable
            key={id}
            onPress={() => onElegir(id)}
            onLayout={({ nativeEvent: { layout } }) => {
              medidas.current.set(id, { x: layout.x, width: layout.width });
              if (esEl) acomodar(id, false);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${name}, ${cuantos.toLowerCase()}`}
            accessibilityState={{ selected: esEl }}
            style={({ pressed }) => [styles.uno, pressed && styles.apretado]}
          >
            <Animated.Text style={[styles.nombre, { color: esEl ? tokens.text : tokens.sub }, transition]} numberOfLines={1} maxFontSizeMultiplier={TOPE}>
              {name}
            </Animated.Text>
            <Animated.Text style={[styles.cuenta, { color: tokens.sub }, transition]} numberOfLines={1} maxFontSizeMultiplier={TOPE}>
              {cuantos}
            </Animated.Text>
            <View style={[styles.linea, esEl && { borderWidth: BORDE, borderColor: tokens.sub2 }]}>
              {esEl ? palette.map((color) => <View key={color} style={[styles.tramo, { backgroundColor: color }]} />) : null}
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
});

const BORDE = 1;

const styles = StyleSheet.create({
  contenido: { paddingHorizontal: AL_COSTADO, gap: 22 },
  uno: { minWidth: 44 },
  apretado: { opacity: 0.7 },
  nombre: { fontSize: 21, lineHeight: NOMBRE.renglon, fontWeight: '800', letterSpacing: -0.3 },
  cuenta: { fontSize: 13, lineHeight: NOMBRE.cuenta },
  linea: { flexDirection: 'row', height: NOMBRE.linea, marginTop: NOMBRE.aire, borderRadius: NOMBRE.linea / 2, overflow: 'hidden' },
  tramo: { flex: 1 },
});
