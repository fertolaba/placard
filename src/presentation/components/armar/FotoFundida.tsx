import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import type { BodyZone } from '../../../domain/entities/Garment';
import type { FotoDePrenda } from '../../../domain/services/FondoDeFoto';
import { SIN_CAMBIOS, type Orientacion } from '../../../domain/services/orientacion';
import { useFondoDePrenda } from '../../hooks/useFondoDePrenda';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { Silhouette, zoneDimensions } from '../outfits/GarmentSilhouettes';
import { encajarFoto, encajarPrenda } from './encajarFoto';

const RADIO = 16;
/** En un cuadro muy chico (las miniaturas) las esquinas se achican, o la foto quedaría como una píldora. */
const LADO_SOBRE_RADIO = 3.5;
/** La silueta deja aire alrededor, como la prenda en su foto. */
const PARTE_SILUETA = 0.8;
/** Al recortar el aire la foto se agranda: se pide con más puntos desde el principio, para que no se vea borrosa ni se vuelva a cargar. */
const NITIDEZ_AL_RECORTAR = 2;
const ACERCARSE = { transitionProperty: 'transform', transitionDuration: 250, transitionTimingFunction: 'ease-out' } as const;

/** Ancho ÷ alto de las fotos ya vistas: cuando una vuelve a la pantalla, sale recortada desde el primer cuadro. */
const proporciones = new Map<string, number>();

interface FotoProps {
  foto: FotoDePrenda;
  uri: string;
  orientacion: Orientacion;
  ancho: number;
  alto: number;
  dejarLaAnterior: boolean;
  recortarAire: boolean;
  papel: string | undefined;
  onFallo: () => void;
}

function Foto({ foto, uri, orientacion, ancho, alto, dejarLaAnterior, recortarAire, papel, onFallo }: FotoProps) {
  const { tokens, reducedMotion } = useOutfitsTheme();
  const fondo = useFondoDePrenda(foto);
  const clave = foto.photoRef ?? foto.id;
  const [medida, setMedida] = useState<{ clave: string; proporcion: number } | null>(null);
  const proporcion = medida?.clave === clave ? medida.proporcion : proporciones.get(clave);

  const claro = fondo?.tipo === 'claro';
  const entera = encajarFoto(ancho, alto, proporcion, orientacion);
  let { width, height } = entera;
  let transform: ViewStyle['transform'] = entera.transform;
  const nitidez = recortarAire ? NITIDEZ_AL_RECORTAR : 1;
  if (recortarAire) {
    const [{ scale }, rotar, espejar] = entera.transform as [{ scale: number }, { rotate: string }, { scaleX: number }];
    const prenda =
      claro && fondo.prenda && proporcion !== undefined
        ? encajarPrenda(ancho, alto, proporcion, orientacion, fondo.prenda)
        : { translateX: 0, translateY: 0, scale };
    transform = [{ translateX: prenda.translateX }, { translateY: prenda.translateY }, { scale: prenda.scale / nitidez }, rotar, espejar];
    // Recorta el cuadro y no la prenda: lo que la medida no haya visto se sigue viendo mientras haya lugar.
    if (claro) [width, height] = [ancho, alto];
  }
  const Vista = recortarAire ? Animated.View : View;

  const redondeada = !claro && fondo?.tipo !== 'transparente';
  return (
    // La mezcla necesita el color del papel en su padre inmediato: así da igual la opacidad de la fila. El overflow de `recorte`
    // también evita que React Native saque a la foto de adentro de esta vista.
    <View
      style={[
        styles.recorte,
        { width, height },
        claro && { backgroundColor: papel ?? tokens.lienzo },
        redondeada && { borderRadius: Math.min(RADIO, Math.min(ancho, alto) / LADO_SOBRE_RADIO) },
      ]}
    >
      <View
        collapsable={false}
        style={[
          StyleSheet.absoluteFill,
          claro && styles.mezcla,
          // Un gris claro primero se lleva a blanco: multiplicado así nomás dejaría un rectángulo gris.
          claro && fondo.luz < 1 && { filter: [{ brightness: 1 / fondo.luz }] },
        ]}
      >
        {/* Siempre del mismo tamaño: lo que cambia al saber la proporción es el recorte, y la foto no se mueve ni se vuelve a cargar. Se
            transforma esta vista y no la imagen, que se mide por su marco y girada se vería mal. */}
        <Vista
          collapsable={false}
          style={[
            styles.foto,
            {
              width: ancho * nitidez,
              height: alto * nitidez,
              left: (width - ancho * nitidez) / 2,
              top: (height - alto * nitidez) / 2,
              transform,
            },
            recortarAire && !reducedMotion && ACERCARSE,
          ]}
        >
          <Image
            // En la nube la dirección firmada cambia a diario: con la referencia, la caché sigue sirviendo.
            source={{ uri, cacheKey: clave }}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            contentPosition="center"
            transition={reducedMotion ? 0 : { duration: 150, skipOnCacheHit: 'memory' }}
            cachePolicy="memory-disk"
            recyclingKey={dejarLaAnterior ? undefined : foto.id}
            onLoad={({ source }) => {
              if (!(source.width > 0 && source.height > 0)) return;
              const nueva = source.width / source.height;
              proporciones.set(clave, nueva);
              if (nueva !== proporcion) setMedida({ clave, proporcion: nueva });
            }}
            onError={onFallo}
          />
        </Vista>
      </View>
    </View>
  );
}

interface SiluetaProps {
  zona: BodyZone | null;
  colorHex: string | null;
  ancho: number;
  alto: number;
}

/** Sin foto: la silueta con el color de la prenda, y el punteado para que una clara también se vea. Si falta un dato, solo el punteado. */
function SinFoto({ zona, colorHex, ancho, alto }: SiluetaProps) {
  const { tokens } = useOutfitsTheme();
  const zone = zona ?? 'torso';
  const base = zoneDimensions(zone, 1);
  const size = Math.min(ancho / base.width, alto / base.height) * PARTE_SILUETA;
  const punteado = <Silhouette zone={zone} color={null} size={size} dashColor={tokens.lienzoSub} />;
  if (zona === null || colorHex === null) return punteado;
  return (
    <View>
      <Silhouette zone={zone} color={colorHex} size={size} />
      <View style={StyleSheet.absoluteFill}>{punteado}</View>
    </View>
  );
}

interface Props extends SiluetaProps {
  /** `id` identifica a la foto mientras no tenga `photoRef`: el de la prenda o, si todavía no se guardó, su dirección. */
  foto: FotoDePrenda | null;
  /** Al cambiar de foto, la de antes queda a la vista hasta que carga la nueva. */
  dejarLaAnterior?: boolean;
  /** Cómo se ve respecto de su archivo; sin valor, tal cual. */
  orientacion?: Orientacion;
  /** Con fondo claro, agranda la foto hasta que la prenda llene el cuadro. Mientras se mide se ve entera. */
  recortarAire?: boolean;
  /** El color que tiene detrás: con él se funde. Por defecto, el del lienzo. */
  papel?: string;
}

/** Una foto entera y sin estirar, fundida con el papel claro que tiene detrás. Si no hay foto o no carga, la silueta. */
export function FotoFundida({
  foto,
  zona,
  colorHex,
  ancho,
  alto,
  dejarLaAnterior = false,
  orientacion = SIN_CAMBIOS,
  recortarAire = false,
  papel,
}: Props) {
  // Se guarda la dirección que falló, no un sí o no: si la prenda cambia de foto, se vuelve a intentar sola.
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const uri = foto?.imageUri ?? null;
  return foto !== null && uri !== null && uri !== failedUri ? (
    <Foto
      foto={foto}
      uri={uri}
      orientacion={orientacion}
      ancho={ancho}
      alto={alto}
      dejarLaAnterior={dejarLaAnterior}
      recortarAire={recortarAire}
      papel={papel}
      onFallo={() => setFailedUri(uri)}
    />
  ) : (
    <SinFoto zona={zona} colorHex={colorHex} ancho={ancho} alto={alto} />
  );
}

const styles = StyleSheet.create({
  recorte: { overflow: 'hidden' },
  mezcla: { mixBlendMode: 'multiply' },
  foto: { position: 'absolute' },
});
