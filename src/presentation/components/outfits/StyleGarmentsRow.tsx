import { Image } from 'expo-image';
import { memo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { BodyZone, Garment } from '../../../domain/entities/Garment';
import { Silhouette, zoneDimensions } from './GarmentSilhouettes';

/** El recorte es el único camino que guarda un PNG a propósito: lo demás se trata como foto con fondo. */
const isCutout = (photoRef: string | null) => photoRef !== null && /\.png$/i.test(photoRef);

interface ZoneProps {
  zone: BodyZone;
  garment: Garment | null;
  size: number;
  dashColor?: string; // para el contorno sobre fondos claros
}

/** La foto de una prenda en el lugar de su zona o, si falta, la silueta punteada. La usa el resumen del placard en Perfil. */
export const ZoneGarment = memo(function ZoneGarment({ zone, garment, size, dashColor }: ZoneProps) {
  // Se guarda la dirección que falló, no un sí o no: si la prenda cambia de foto, se vuelve a intentar sola.
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const uri = garment?.imageUri ?? null;

  if (!garment || uri === null || uri === failedUri) return <Silhouette zone={zone} color={null} size={size} dashColor={dashColor} />;

  const dimensions = zoneDimensions(zone, size);
  const image = (
    <Image
      // En la nube la dirección firmada cambia a diario: con la referencia, la caché sigue sirviendo.
      source={{ uri, cacheKey: garment.photoRef ?? garment.id }}
      style={isCutout(garment.photoRef) ? dimensions : styles.cardPhoto}
      contentFit="contain"
      transition={150}
      cachePolicy="memory-disk"
      recyclingKey={garment.id}
      accessibilityElementsHidden
      onError={() => setFailedUri(uri)}
    />
  );
  if (isCutout(garment.photoRef)) return image;
  // La sombra va en una vista aparte y con fondo: sin fondo, Android no la dibuja y "contain" dejaría bandas vacías.
  return <View style={[styles.card, dimensions]}>{image}</View>;
});

const styles = StyleSheet.create({
  card: {
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.92)',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  cardPhoto: { flex: 1, borderRadius: 10 },
});
