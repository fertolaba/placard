import { Image } from 'expo-image';
import { useEffect, useEffectEvent, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import type { PrendaRecreada } from '../../../domain/entities/LookRecreado';
import { zonasDelLook, type Medidas } from '../../referentes/zonasDelLook';
import { makeStyles } from '../../theme/makeStyles';
import { describirTuVersion } from './descripcion';
import { SiluetaEnCuadro } from './SiluetaDeLugar';

/** Lo más ancha que puede ser una silueta, sobre el ancho del look: sin este tope, un zapato sería más grande que una remera. */
const ANCHO_DE_SILUETA = 0.6;

type EstadoDeFoto = 'a-la-vista' | 'fallo';

interface Props {
  prendas: readonly PrendaRecreada[];
  style?: StyleProp<ViewStyle>; // las medidas
  onPreparada?: () => void; // ya se ven todas las prendas; la que no pudo cargar su foto, con su silueta
  sinFundido?: boolean; // para capturarla: a mitad del fundido las fotos saldrían lavadas
}

/** El look armado con el placard, de arriba hacia abajo, sobre el fondo claro de las cartas de Guardados. */
export function TuRopaArmada({ prendas, style, onPreparada, sinFundido = false }: Props) {
  const styles = useStyles();
  const reducedMotion = useReducedMotion();
  const [lienzo, setLienzo] = useState<Medidas | null>(null);
  // Por dirección, no por prenda: si una prenda cambia de foto, se vuelve a intentar sola.
  const [fotos, setFotos] = useState<Readonly<Record<string, EstadoDeFoto>>>({});
  const anotar = (uri: string, estado: EstadoDeFoto) =>
    setFotos((actuales) => (actuales[uri] === estado ? actuales : { ...actuales, [uri]: estado }));

  const cuadros = lienzo ? zonasDelLook(prendas.map(({ original }) => original.lugar), lienzo) : [];
  const anchoDeSilueta = (lienzo?.ancho ?? 0) * ANCHO_DE_SILUETA;
  const preparada = lienzo !== null && prendas.every(({ garment }) => !garment?.imageUri || fotos[garment.imageUri] !== undefined);
  const avisar = useEffectEvent(() => onPreparada?.());
  useEffect(() => {
    if (preparada) avisar();
  }, [preparada]);

  return (
    <View style={[styles.fondo, style]} accessible accessibilityRole="image" accessibilityLabel={describirTuVersion(prendas)}>
      <View
        style={styles.lienzo}
        pointerEvents="none"
        onLayout={({ nativeEvent: { layout } }) => {
          if (layout.width > 0 && layout.height > 0) setLienzo({ ancho: layout.width, alto: layout.height });
        }}
      >
        {cuadros.map(({ x, y, ancho, alto }, indice) => {
          const { garment, original } = prendas[indice];
          const uri = garment?.imageUri;
          return (
            <View key={indice} style={[styles.prenda, { left: x, top: y, width: ancho, height: alto }]}>
              {garment && uri && fotos[uri] !== 'fallo' ? (
                <Image
                  // En la nube la dirección firmada cambia a diario: con la referencia, la caché sigue sirviendo.
                  source={{ uri, cacheKey: garment.photoRef ?? garment.id }}
                  style={StyleSheet.absoluteFill}
                  contentFit="contain"
                  transition={sinFundido || reducedMotion ? 0 : 150}
                  cachePolicy="memory-disk"
                  recyclingKey={garment.id}
                  onDisplay={() => anotar(uri, 'a-la-vista')}
                  onError={() => anotar(uri, 'fallo')}
                />
              ) : (
                <SiluetaEnCuadro
                  lugar={original.lugar}
                  calzadoTipo={garment ? garment.calzadoTipo : original.calzadoTipo}
                  relleno={garment?.colorHex}
                  ancho={Math.min(ancho, anchoDeSilueta)}
                  alto={alto}
                />
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  fondo: { overflow: 'hidden', backgroundColor: colors.photoCell },
  lienzo: { flex: 1, margin: 10 },
  prenda: { position: 'absolute', alignItems: 'center' },
}));
