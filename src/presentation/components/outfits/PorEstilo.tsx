import { useBottomTabBarHeight } from 'expo-router/js-tabs';
import { useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { ActivityIndicator, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Garment } from '../../../domain/entities/Garment';
import type { SavedOutfit } from '../../../domain/entities/SavedOutfit';
import type { StyleId } from '../../../domain/entities/StyleReference';
import type { OutfitPreferences } from '../../../domain/services/outfitPreferences';
import { ESTILOS_VISUALES } from '../../outfits/estilosVisuales';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { conSusAccesorios, guardadoDeEstilo, looksDelEstilo, type LookDeEstilo } from '../../outfits/porEstilo';
import type { StyleCoverage } from '../../outfits/styleVariants';
import { BotonDeAccesorios } from './BotonDeAccesorios';
import { CartaQueFalta } from './CartaQueFalta';
import { EncabezadoDePorEstilo } from './EncabezadoDePorEstilo';
import { LooksDelEstilo } from './LooksDelEstilo';
import { AIRES, FRASE_DE_ESTILO, medidasDePorEstilo, TOPE } from './medidasDePorEstilo';
import { NombresDeEstilo } from './NombresDeEstilo';
import { TusPrendas } from './TusPrendas';

const SIN_LOOKS: readonly LookDeEstilo[] = [];

interface Props {
  coverages: readonly StyleCoverage[]; // en el orden en que se muestran
  coverage: StyleCoverage; // la del estilo elegido
  preferences: OutfitPreferences | null; // lo aprendido: desempata el orden. null = todavía carga
  placard: readonly Garment[]; // entero, aunque el estilo use solo lo que va con un referente: de ahí salen los accesorios
  guardados: ReadonlySet<string>;
  conAccesorios: boolean | null; // null = no se sabe todavía, o no hay ninguno: sin botón
  onCambiarAccesorios: (mostrar: boolean) => void;
  onElegir: (id: StyleId) => void;
  onGuardar: (outfit: SavedOutfit) => void;
  onIrALaSeccion: (animado: boolean) => void;
}

/** "Por estilo": los nombres, la carta con los looks del elegido (o lo que le falta) y las prendas que van con él. */
export function PorEstilo({
  coverages,
  coverage,
  preferences,
  placard,
  guardados,
  conAccesorios,
  onCambiarAccesorios,
  onElegir,
  onGuardar,
  onIrALaSeccion,
}: Props) {
  const { tokens, transition } = useOutfitsTheme();
  const router = useRouter();
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tapado = insets.top + useBottomTabBarHeight();
  const medidas = useMemo(() => medidasDePorEstilo({ width, height }, tapado, fontScale), [width, height, tapado, fontScale]);

  const styleId = coverage.reference.id;
  const { frase, papel } = ESTILOS_VISUALES[styleId];
  const sinAccesorios = useMemo(() => (preferences ? looksDelEstilo(coverage, preferences) : SIN_LOOKS), [coverage, preferences]);
  const looks = useMemo(() => (conAccesorios ? conSusAccesorios(sinAccesorios, placard) : sinAccesorios), [sinAccesorios, placard, conAccesorios]);

  const bajar = useCallback(() => onIrALaSeccion(true), [onIrALaSeccion]);
  const volver = useCallback(() => onIrALaSeccion(false), [onIrALaSeccion]);
  const guardar = useCallback((look: LookDeEstilo) => onGuardar(guardadoDeEstilo(look, styleId)), [onGuardar, styleId]);
  const cargar = useCallback(() => router.push('/add-garment'), [router]);
  const verFicha = useCallback((id: string) => router.push({ pathname: '/garment/[id]', params: { id } }), [router]);

  return (
    // Con el encabezado arriba de todo, abajo siempre hay para llenar la pantalla: un estilo con poco no la corre al elegirlo.
    <View style={{ minHeight: medidas.altoUtil }}>
      <EncabezadoDePorEstilo onTocar={bajar} />
      <View style={styles.nombres}>
        <NombresDeEstilo coverages={coverages} elegido={styleId} onElegir={onElegir} />
      </View>
      <View style={[styles.frase, { minHeight: medidas.altoFrase }]}>
        <Animated.Text
          style={[styles.fraseTexto, { color: tokens.sub }, transition]}
          numberOfLines={FRASE_DE_ESTILO.renglones}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
          maxFontSizeMultiplier={TOPE}
        >
          {frase}
        </Animated.Text>
        {looks.length > 0 && conAccesorios !== null ? <BotonDeAccesorios prendido={conAccesorios} onCambiar={onCambiarAccesorios} /> : null}
      </View>

      {!coverage.complete ? (
        <CartaQueFalta coverage={coverage} medidas={medidas.falta} onCargar={cargar} />
      ) : looks.length > 0 ? (
        <LooksDelEstilo
          key={styleId}
          looks={looks}
          papel={papel}
          medidas={medidas}
          guardados={guardados}
          onGuardar={guardar}
          onVolverALaSeccion={volver}
        />
      ) : (
        // Espera a lo aprendido: si no, los looks que empatan cambiarían de lugar mientras se miran.
        <ActivityIndicator style={{ height: medidas.look.alto }} color={tokens.accent} accessibilityLabel="Cargando los looks" />
      )}
      <TusPrendas key={`prendas-${styleId}`} coverage={coverage} papel={papel} onVer={verFicha} />
    </View>
  );
}

const styles = StyleSheet.create({
  nombres: { marginTop: AIRES.nombres },
  frase: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, marginTop: AIRES.frase, marginBottom: AIRES.carta },
  fraseTexto: { flex: 1, fontSize: 14, lineHeight: FRASE_DE_ESTILO.renglon },
});
