import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CATEGORY_ZONE, type Garment, type ZonaDeLook } from '../../../domain/entities/Garment';
import type { Outfit } from '../../../domain/entities/Outfit';
import { colorIdea } from '../../../domain/services/outfitExplanation';
import { PAPER, useOutfitsTheme } from '../../outfits/outfitsTheme';
import { FotoFundida } from '../armar/FotoFundida';
import type { Cuadro } from '../saved/cuadrosDelCollage';
import { composicionDeLaCarta, ubicarAccesorios } from './composicionDeLaCarta';
import { LineaDePaleta } from './LineaDePaleta';
import { AIRE_ARRIBA, AIRE_FRASE, FRASE, MARGEN_DE_TEXTO, TITULO, type MedidasDelMazo } from './medidasDelMazo';

function Pieza({ garment, cuadro }: { garment: Garment | null; cuadro: Cuadro | undefined }) {
  if (!garment || !cuadro) return null;
  return (
    <View style={[styles.pieza, { left: cuadro.x, top: cuadro.y, width: cuadro.ancho, height: cuadro.alto }]}>
      <FotoFundida
        foto={garment}
        zona={CATEGORY_ZONE[garment.category]}
        colorHex={garment.colorHex}
        ancho={cuadro.ancho}
        alto={cuadro.alto}
        recortarAire
      />
    </View>
  );
}

interface Props {
  outfit: Outfit;
  accesorios: readonly Garment[];
  medidas: MedidasDelMazo;
  radio: number;
}

/** Una idea del mazo como una página de revista: las fotos fundidas con el papel, el título y la paleta, en una sola superficie. */
export const CaraDeLaCarta = memo(function CaraDeLaCarta({ outfit, accesorios, medidas, radio }: Props) {
  const { tokens, scheme } = useOutfitsTheme();
  const { ancho, alto, altoFotos, altoTitulo } = medidas;
  const en = (zona: ZonaDeLook) => outfit.garments.find(({ category }) => CATEGORY_ZONE[category] === zona) ?? null;
  const calzado = en('pies');
  const { accesorioArriba, accesorioAbajo } = ubicarAccesorios(accesorios);
  const cuadros = composicionDeLaCarta(ancho, altoFotos, {
    calzado: calzado !== null,
    accesorioArriba: accesorioArriba !== null,
    accesorioAbajo: accesorioAbajo !== null,
  });
  return (
    // Queda dibujada como una sola imagen: al arrastrarla, las fotos no se vuelven a fundir en cada cuadro.
    <View
      shouldRasterizeIOS
      renderToHardwareTextureAndroid
      style={[styles.cara, { width: ancho, height: alto, borderRadius: radio, backgroundColor: tokens.lienzo }]}
    >
      <View style={{ height: altoFotos }}>
        <Pieza garment={en('torso')} cuadro={cuadros.arriba} />
        <Pieza garment={en('piernas')} cuadro={cuadros.abajo} />
        <Pieza garment={calzado} cuadro={cuadros.calzado} />
        <Pieza garment={accesorioArriba} cuadro={cuadros.accesorioArriba} />
        <Pieza garment={accesorioAbajo} cuadro={cuadros.accesorioAbajo} />
      </View>
      <View style={styles.texto}>
        <View style={[styles.fila, { height: altoTitulo }]}>
          <Text style={styles.titulo} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={TITULO.tope}>
            {outfit.title}
          </Text>
          <View style={styles.match}>
            <Text style={styles.porcentaje} maxFontSizeMultiplier={1.1}>
              {outfit.matchPercent}%
            </Text>
            <Text style={styles.palabraMatch} maxFontSizeMultiplier={1.3}>
              match
            </Text>
          </View>
        </View>
        {/* Sin "con detalles que se repiten": no entra en un renglón, y están en "Por qué combina". */}
        <Text style={styles.frase} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={FRASE.tope}>
          {colorIdea(outfit.garments)}
        </Text>
        <View style={styles.paleta}>
          <LineaDePaleta garments={outfit.garments} />
        </View>
      </View>
      {/* Va encima y no como borde de la carta: correría la composición. */}
      {scheme === 'light' ? <View style={[styles.borde, { borderRadius: radio, borderColor: tokens.cardBorder }]} /> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  cara: { overflow: 'hidden' },
  pieza: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  texto: { flex: 1, paddingTop: AIRE_ARRIBA, paddingHorizontal: MARGEN_DE_TEXTO },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titulo: { flex: 1, fontSize: 23, lineHeight: TITULO.renglon, fontWeight: '800', letterSpacing: -0.3, color: PAPER.text },
  match: { flexShrink: 0, alignItems: 'flex-end' },
  porcentaje: { fontSize: 30, lineHeight: 32, fontWeight: '800', fontVariant: ['tabular-nums'], color: PAPER.text },
  palabraMatch: { fontSize: 13, lineHeight: 16, color: PAPER.sub },
  frase: { marginTop: AIRE_FRASE, fontSize: 15, lineHeight: FRASE.renglon, color: PAPER.sub },
  paleta: { position: 'absolute', left: MARGEN_DE_TEXTO, right: MARGEN_DE_TEXTO, bottom: MARGEN_DE_TEXTO },
  borde: { ...StyleSheet.absoluteFill, borderWidth: 1, pointerEvents: 'none' },
});
