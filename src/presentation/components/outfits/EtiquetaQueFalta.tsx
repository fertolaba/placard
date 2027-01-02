import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { contrastRatio } from '../../../core/utils/color';
import { textoSobreEtiqueta } from '../../outfits/estilosVisuales';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { conArticulo } from '../../outfits/porEstilo';
import type { Cuadro } from '../saved/cuadrosDelCollage';
import { enMayuscula, INTERLINEA, letraDeLaPieza, MARGENES, ROTULO, trazoDeEtiqueta } from './etiquetasDeLaCarta';
import { TOPE } from './medidasDePorEstilo';

/** Con menos que esto, una etiqueta clara se pierde en el papel y lleva un borde. */
const CONTRASTE_MINIMO = 1.5;

interface Props {
  label: string; // la pieza que falta, como está en el catálogo
  color: string;
  papel: string;
  cuadro: Cuadro;
  acostada: boolean;
  escalaDeLetra: number;
  onTocar: () => void;
}

/** Una etiqueta de ropa como las de un local, con la pieza que falta. Un toque abre cargar prenda. */
export const EtiquetaQueFalta = memo(function EtiquetaQueFalta({ label, color, papel, cuadro, acostada, escalaDeLetra, onTocar }: Props) {
  const { tokens } = useOutfitsTheme();
  const { x, y, ancho, alto } = cuadro;
  const letra = Math.min(escalaDeLetra, TOPE);
  const nombre = enMayuscula(label);
  const tamano = letraDeLaPieza(nombre, cuadro, acostada, letra);
  const margen = MARGENES[acostada ? 'acostada' : 'parada'];
  const texto = { color: textoSobreEtiqueta(color) };
  return (
    <Pressable
      onPress={onTocar}
      accessibilityRole="button"
      accessibilityLabel={`Te falta ${conArticulo(label)}`}
      accessibilityHint="Abre Cargar prenda"
      style={({ pressed }) => [styles.etiqueta, { left: x, top: y, width: ancho, height: alto }, pressed && styles.apretada]}
    >
      <Svg width={ancho} height={alto} style={StyleSheet.absoluteFill}>
        <Path
          d={trazoDeEtiqueta(ancho, alto, acostada)}
          fill={color}
          fillRule="evenodd"
          stroke={contrastRatio(color, papel) < CONTRASTE_MINIMO ? tokens.lienzoSub : color}
          strokeWidth={1}
          strokeLinejoin="round"
        />
      </Svg>
      <View style={[styles.texto, { left: margen.izquierda, right: margen.derecha, bottom: margen.abajo }]}>
        {/* La letra ya viene con su escala: el tamaño del nombre se calcula para que entre. */}
        <Text style={[styles.rotulo, { fontSize: ROTULO.tamano * letra, lineHeight: ROTULO.renglon * letra }, texto]} allowFontScaling={false} numberOfLines={1}>
          Te falta
        </Text>
        <Text
          style={[styles.nombre, { fontSize: tamano, lineHeight: tamano * INTERLINEA }, texto]}
          allowFontScaling={false}
          numberOfLines={3}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
        >
          {nombre}
        </Text>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  etiqueta: { position: 'absolute' },
  apretada: { opacity: 0.8 },
  texto: { position: 'absolute' },
  rotulo: { fontWeight: '500' },
  nombre: { fontWeight: '800' },
});
