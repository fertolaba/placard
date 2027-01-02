import { Ionicons } from '@expo/vector-icons';
import { memo, useEffect, useRef } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View, type AccessibilityActionEvent, type ViewInstance } from 'react-native';
import { conAccesorios } from '../../outfits/accesoriosEnFrase';
import { PAPER, useOutfitsTheme } from '../../outfits/outfitsTheme';
import { textoDeLaCarta, type LookDeEstilo } from '../../outfits/porEstilo';
import { PressableScale } from '../PressableScale';
import { FotosDelLook } from './FotosDelLook';
import { AIRE_ARRIBA, MARGEN_DE_TEXTO } from './medidasDelMazo';
import { RADIO_DE_CARTA, TEXTO_DE_LOOK, TOPE, type MedidasDeCarta } from './medidasDePorEstilo';

const CORAZON = 54;

/** Lo que se lee de un look: lo mismo en la carta que en la grilla. */
export const lookEnVoz = ({ titulo, garments, accesorios, matchPercent }: LookDeEstilo): string =>
  [titulo, garments.map(({ name }) => name).join(', '), conAccesorios(accesorios), `${matchPercent}% match`].filter(Boolean).join('. ');

interface Props {
  look: LookDeEstilo;
  indice: number;
  total: number;
  papel: string;
  medidas: MedidasDeCarta;
  aLaVista: boolean;
  guardado: boolean;
  onGuardar: (look: LookDeEstilo) => void;
  onPasar: (lugar: number) => void; // con el lector de pantalla
  tomarFoco: () => boolean; // si el lector tiene que pasar a esta carta
}

/** Un look del estilo: la misma página de revista que la carta del mazo, sobre el papel del estilo. */
export const CartaDeEstilo = memo(function CartaDeEstilo({
  look,
  indice,
  total,
  papel,
  medidas: { ancho, alto, altoFotos },
  aLaVista,
  guardado,
  onGuardar,
  onPasar,
  tomarFoco,
}: Props) {
  const { tokens, scheme } = useOutfitsTheme();
  const cara = useRef<ViewInstance>(null);
  useEffect(() => {
    if (aLaVista && tomarFoco() && cara.current) AccessibilityInfo.sendAccessibilityEvent(cara.current, 'focus');
  }, [aLaVista, tomarFoco]);

  const guardar = guardado ? 'Quitar de guardados' : 'Guardar outfit';
  const acciones = [
    { name: 'guardar', label: guardar },
    ...(indice < total - 1 ? [{ name: 'siguiente', label: 'Siguiente look' }] : []),
    ...(indice > 0 ? [{ name: 'anterior', label: 'Look anterior' }] : []),
  ];
  const onAccion = ({ nativeEvent: { actionName } }: AccessibilityActionEvent) => {
    if (actionName === 'guardar') onGuardar(look);
    else onPasar(indice + (actionName === 'siguiente' ? 1 : -1));
  };
  return (
    <View style={{ width: ancho, height: alto }}>
      {/* Queda dibujada como una sola imagen, como la del mazo: al deslizarla, las fotos no se vuelven a fundir en cada cuadro. */}
      <View
        ref={cara}
        shouldRasterizeIOS
        renderToHardwareTextureAndroid
        accessible
        accessibilityLabel={`${lookEnVoz(look)}. ${indice + 1} de ${total}`}
        accessibilityActions={acciones}
        onAccessibilityAction={onAccion}
        style={[styles.cara, { backgroundColor: papel }]}
      >
        <FotosDelLook garments={look.garments} accesorios={look.accesorios} ancho={ancho} alto={altoFotos} papel={papel} />
        <View style={styles.texto}>
          <Text style={styles.titulo} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={TOPE}>
            {look.titulo}
          </Text>
          <Text style={styles.cuenta} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={TOPE}>
            {textoDeLaCarta(look.matchPercent, indice, total)}
          </Text>
        </View>
        {scheme === 'light' ? <View style={[styles.borde, { borderColor: tokens.cardBorder }]} /> : null}
      </View>
      <View style={[styles.lugarDelCorazon, { height: alto - altoFotos }]}>
        <PressableScale
          onPress={() => onGuardar(look)}
          accessibilityRole="button"
          accessibilityLabel={`${guardar}: ${look.titulo}`}
          accessibilityState={{ selected: guardado }}
          style={[styles.corazon, { backgroundColor: guardado ? tokens.lienzoPrimarySuave : tokens.primary }]}
        >
          <Ionicons name="heart" size={26} color={guardado ? tokens.primary : tokens.onPrimary} />
        </PressableScale>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  cara: { ...StyleSheet.absoluteFill, borderRadius: RADIO_DE_CARTA, overflow: 'hidden' },
  texto: {
    flex: 1,
    justifyContent: 'center',
    gap: TEXTO_DE_LOOK.entre,
    paddingTop: AIRE_ARRIBA,
    paddingBottom: MARGEN_DE_TEXTO,
    paddingLeft: MARGEN_DE_TEXTO,
    paddingRight: MARGEN_DE_TEXTO + CORAZON + 12,
  },
  titulo: { fontSize: 22, lineHeight: TEXTO_DE_LOOK.titulo, fontWeight: '800', letterSpacing: -0.3, color: PAPER.text },
  cuenta: { fontSize: 15, lineHeight: TEXTO_DE_LOOK.cuenta, fontVariant: ['tabular-nums'], color: PAPER.sub },
  lugarDelCorazon: {
    position: 'absolute',
    right: MARGEN_DE_TEXTO,
    bottom: 0,
    justifyContent: 'center',
    paddingTop: AIRE_ARRIBA,
    paddingBottom: MARGEN_DE_TEXTO,
  },
  corazon: { width: CORAZON, height: CORAZON, borderRadius: CORAZON / 2, alignItems: 'center', justifyContent: 'center' },
  borde: { ...StyleSheet.absoluteFill, borderWidth: 1, borderRadius: RADIO_DE_CARTA, pointerEvents: 'none' },
});
