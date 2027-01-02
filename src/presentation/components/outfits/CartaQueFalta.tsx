import { memo } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { ESTILOS_VISUALES } from '../../outfits/estilosVisuales';
import { PAPER, useOutfitsTheme } from '../../outfits/outfitsTheme';
import { loQueFalta, textosDeLoQueFalta } from '../../outfits/porEstilo';
import { STYLE_ZONES, zoneGarments, type StyleCoverage } from '../../outfits/styleVariants';
import { PressableScale } from '../PressableScale';
import { EtiquetaQueFalta } from './EtiquetaQueFalta';
import { lugaresDeLaCarta, trazoDelHilo } from './etiquetasDeLaCarta';
import { PiezaDelLook } from './FotosDelLook';
import { AIRE_ARRIBA, AL_BORDE, MARGEN_DE_TEXTO } from './medidasDelMazo';
import { RADIO_DE_CARTA, TEXTO_DE_FALTA, TEXTO_DE_LOOK, TOPE, type MedidasDeCarta } from './medidasDePorEstilo';

interface Props {
  coverage: StyleCoverage; // con al menos una zona vacía
  medidas: MedidasDeCarta;
  onCargar: () => void;
}

/** La carta de un estilo al que le falta algo: tus prendas en su lugar y, donde no hay, la etiqueta de la pieza que va. */
export const CartaQueFalta = memo(function CartaQueFalta({ coverage, medidas: { ancho, alto, altoFotos }, onCargar }: Props) {
  const { tokens, scheme } = useOutfitsTheme();
  const { fontScale } = useWindowDimensions();
  const textos = textosDeLoQueFalta(coverage);
  if (!textos) return null;
  const { papel, etiquetas } = ESTILOS_VISUALES[coverage.reference.id];
  const lugares = lugaresDeLaCarta(ancho, altoFotos, coverage.missingZones);
  const prendas = zoneGarments(coverage);
  const tenes = STYLE_ZONES.flatMap((zona) => prendas[zona]?.name ?? []);
  return (
    <View style={[styles.carta, { width: ancho, height: alto, backgroundColor: papel }]}>
      <View style={{ height: altoFotos }}>
        <View
          shouldRasterizeIOS
          renderToHardwareTextureAndroid
          accessible={tenes.length > 0}
          accessibilityLabel={`Ya tenés: ${tenes.join(', ')}`}
          style={[StyleSheet.absoluteFill, { backgroundColor: papel }]}
        >
          {STYLE_ZONES.map((zona) => (
            <PiezaDelLook key={zona} garment={prendas[zona]} cuadro={lugares[zona].cuadro} papel={papel} />
          ))}
          {/* Van atrás de las etiquetas: cada hilo se ve también por su agujerito. */}
          <Svg width={ancho} height={altoFotos} style={StyleSheet.absoluteFill}>
            {STYLE_ZONES.map((zona) => {
              const { hilo } = lugares[zona];
              return hilo ? <Path key={zona} d={trazoDelHilo(hilo)} fill="none" stroke={tokens.lienzoSub} strokeWidth={1} /> : null;
            })}
          </Svg>
        </View>
        {loQueFalta(coverage).map(({ zona, label }) => (
          <EtiquetaQueFalta
            key={zona}
            label={label}
            color={etiquetas[zona]}
            papel={papel}
            cuadro={lugares[zona].cuadro}
            acostada={zona === 'pies'}
            escalaDeLetra={fontScale}
            onTocar={onCargar}
          />
        ))}
      </View>
      <View style={[styles.texto, !textos.conBoton && styles.sinBoton]}>
        <View accessible accessibilityLabel={`${textos.titulo}. ${textos.detalle}`} style={styles.textos}>
          <Text style={styles.titulo} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={TOPE}>
            {textos.titulo}
          </Text>
          <Text style={styles.detalle} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={TOPE}>
            {textos.detalle}
          </Text>
        </View>
        {textos.conBoton ? (
          <PressableScale onPress={onCargar} accessibilityRole="button" style={[styles.boton, { backgroundColor: tokens.primary }]}>
            <Text style={[styles.botonTexto, { color: tokens.onPrimary }]} numberOfLines={1} maxFontSizeMultiplier={TOPE}>
              Cargar una prenda
            </Text>
          </PressableScale>
        ) : null}
      </View>
      {scheme === 'light' ? <View style={[styles.borde, { borderColor: tokens.cardBorder }]} /> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  carta: { marginLeft: AL_BORDE, borderRadius: RADIO_DE_CARTA, overflow: 'hidden' },
  texto: { flex: 1, justifyContent: 'space-between', paddingTop: AIRE_ARRIBA, paddingHorizontal: MARGEN_DE_TEXTO, paddingBottom: TEXTO_DE_FALTA.abajo },
  sinBoton: { justifyContent: 'center' }, // sin botón, los dos textos van en el medio de su lugar
  textos: { gap: TEXTO_DE_LOOK.entre },
  titulo: { fontSize: 22, lineHeight: TEXTO_DE_FALTA.titulo, fontWeight: '800', letterSpacing: -0.3, color: PAPER.text },
  detalle: { fontSize: 14, lineHeight: TEXTO_DE_FALTA.detalle, color: PAPER.sub },
  // A lo ancho de su texto: en un iPhone SE, a la derecha queda el botón luna/sol.
  boton: { alignSelf: 'flex-start', minHeight: TEXTO_DE_FALTA.boton, borderRadius: TEXTO_DE_FALTA.boton / 2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  botonTexto: { fontSize: 15, fontWeight: '700' },
  borde: { ...StyleSheet.absoluteFill, borderWidth: 1, borderRadius: RADIO_DE_CARTA, pointerEvents: 'none' },
});
