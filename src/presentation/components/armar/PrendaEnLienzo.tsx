import { Image } from 'expo-image';
import { memo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { CATEGORY_ZONE, type Garment } from '../../../domain/entities/Garment';
import { useFondoDePrenda } from '../../hooks/useFondoDePrenda';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { Silhouette, zoneDimensions } from '../outfits/GarmentSilhouettes';
import { SinCalzado } from './SinCalzado';

export interface PrendaEnLienzoProps {
  garment: Garment | null; // null = "Sin calzado"
  ancho: number;
  alto: number;
}

const RADIO = 16;
/** La silueta deja aire alrededor, como la prenda en su foto. */
const PARTE_SILUETA = 0.8;

/** Ancho ÷ alto de las fotos ya vistas: cuando una vuelve a la pantalla, sale recortada desde el primer cuadro. */
const proporciones = new Map<string, number>();

interface FotoProps {
  garment: Garment;
  uri: string;
  ancho: number;
  alto: number;
  onFallo: () => void;
}

function Foto({ garment, uri, ancho, alto, onFallo }: FotoProps) {
  const { tokens, reducedMotion } = useOutfitsTheme();
  const fondo = useFondoDePrenda(garment);
  const clave = garment.photoRef ?? garment.id;
  const [medida, setMedida] = useState<{ clave: string; proporcion: number } | null>(null);
  const proporcion = medida?.clave === clave ? medida.proporcion : proporciones.get(clave);

  // El rectángulo real de la foto, sin las franjas que deja "contain". Hasta saberlo, todo el cuadro.
  const width = proporcion ? Math.min(ancho, alto * proporcion) : ancho;
  const height = proporcion ? width / proporcion : alto;

  const claro = fondo?.tipo === 'claro';
  const redondeada = !claro && fondo?.tipo !== 'transparente';
  return (
    // La mezcla necesita el color del lienzo en su padre inmediato: así da igual la opacidad de la fila. El overflow de `recorte`
    // también evita que React Native saque a la foto de adentro de esta vista.
    <View style={[styles.recorte, { width, height }, claro && { backgroundColor: tokens.lienzo }, redondeada && styles.redondeada]}>
      <View
        collapsable={false}
        style={[
          StyleSheet.absoluteFill,
          claro && styles.mezcla,
          // Un gris claro primero se lleva a blanco: multiplicado así nomás dejaría un rectángulo gris.
          claro && fondo.luz < 1 && { filter: [{ brightness: 1 / fondo.luz }] },
        ]}
      >
        <Image
          // En la nube la dirección firmada cambia a diario: con la referencia, la caché sigue sirviendo.
          source={{ uri, cacheKey: clave }}
          // Siempre del mismo tamaño: lo que cambia al saber la proporción es el recorte, y la foto no se mueve ni se vuelve a cargar.
          style={[styles.foto, { width: ancho, height: alto, left: (width - ancho) / 2, top: (height - alto) / 2 }]}
          contentFit="contain"
          contentPosition="center"
          transition={reducedMotion ? 0 : { duration: 150, skipOnCacheHit: 'memory' }}
          cachePolicy="memory-disk"
          recyclingKey={garment.id}
          onLoad={({ source }) => {
            if (!(source.width > 0 && source.height > 0)) return;
            const nueva = source.width / source.height;
            proporciones.set(clave, nueva);
            if (nueva !== proporcion) setMedida({ clave, proporcion: nueva });
          }}
          onError={onFallo}
        />
      </View>
    </View>
  );
}

/** Sin foto: la silueta con el color de la prenda, y el punteado para que una clara también se vea. */
function SinFoto({ garment, ancho, alto }: { garment: Garment; ancho: number; alto: number }) {
  const { tokens } = useOutfitsTheme();
  const zone = CATEGORY_ZONE[garment.category];
  const base = zoneDimensions(zone, 1);
  const size = Math.min(ancho / base.width, alto / base.height) * PARTE_SILUETA;
  return (
    <View>
      <Silhouette zone={zone} color={garment.colorHex} size={size} />
      <View style={StyleSheet.absoluteFill}>
        <Silhouette zone={zone} color={null} size={size} dashColor={tokens.lienzoSub} />
      </View>
    </View>
  );
}

/** Una prenda sobre el lienzo claro, entera y sin estirar. No responde al dedo ni la lee VoiceOver: de eso se ocupa la fila. */
export const PrendaEnLienzo = memo(function PrendaEnLienzo({ garment, ancho, alto }: PrendaEnLienzoProps) {
  // Se guarda la dirección que falló, no un sí o no: si la prenda cambia de foto, se vuelve a intentar sola.
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const uri = garment?.imageUri ?? null;
  return (
    <View
      style={[styles.cuadro, { width: ancho, height: alto }]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {garment === null ? (
        <SinCalzado ancho={ancho} alto={alto} />
      ) : uri !== null && uri !== failedUri ? (
        <Foto garment={garment} uri={uri} ancho={ancho} alto={alto} onFallo={() => setFailedUri(uri)} />
      ) : (
        <SinFoto garment={garment} ancho={ancho} alto={alto} />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  cuadro: { alignItems: 'center', justifyContent: 'center' },
  recorte: { overflow: 'hidden' },
  redondeada: { borderRadius: RADIO },
  mezcla: { mixBlendMode: 'multiply' },
  foto: { position: 'absolute' },
});
