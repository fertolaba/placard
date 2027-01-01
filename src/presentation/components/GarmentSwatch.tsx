import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { readableOn } from '../../core/utils/color';
import type { Garment, GarmentCategory } from '../../domain/entities/Garment';
import { makeStyles } from '../theme/makeStyles';

const ICONS: Record<GarmentCategory, keyof typeof MaterialCommunityIcons.glyphMap> = {
  arriba: 'tshirt-crew-outline',
  top: 'tshirt-v-outline',
  abajo: 'hanger',
  pollera: 'hanger', // no hay ícono de pollera
  calzado: 'shoe-sneaker',
  accesorio: 'bag-personal-outline',
};

interface Props {
  garment: Garment;
  height: number;
  iconSize?: number;
}

/** Foto de la prenda, siempre entera; si no tiene, un bloque de su color con el ícono de su categoría. */
export function GarmentSwatch({ garment, height, iconSize = 40 }: Props) {
  const styles = useStyles();
  return (
    // Con foto, el fondo claro de tarjeta llena lo que sobra del cuadro (y se ve detrás de un recorte transparente).
    <View style={[styles.swatch, garment.imageUri ? styles.photoSwatch : { backgroundColor: garment.colorHex }, { height }]}>
      {garment.imageUri ? (
        <Image
          // En la nube la dirección firmada cambia a diario: con la referencia, la caché sigue sirviendo.
          source={{ uri: garment.imageUri, cacheKey: garment.photoRef ?? garment.id }}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          recyclingKey={garment.id}
          accessibilityLabel={garment.name}
        />
      ) : (
        <MaterialCommunityIcons name={ICONS[garment.category]} size={iconSize} color={readableOn(garment.colorHex)} />
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  swatch: {
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.swatchBorder,
  },
  photoSwatch: { backgroundColor: colors.photoCell },
}));