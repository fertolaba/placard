import { Image } from 'expo-image';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { readableOn } from '../../core/utils/color';
import { contentPositionOf, getReferenteImages } from './referenteImages';

interface Props {
  referenteId: string;
  iniciales: string;
  color: string;
  size: number;
  foto?: string | null; // la de internet, para los del buscador (los cargados a mano usan la de su carpeta)
}

/** La foto en círculo; si no tiene o no se pudo cargar, círculo de color con las iniciales. El nombre siempre está al lado. */
export function ReferenteAvatar({ referenteId, iniciales, color, size, foto = null }: Props) {
  const { avatar } = getReferenteImages(referenteId);
  const [fotoFallida, setFotoFallida] = useState<string | null>(null);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {avatar !== undefined ? (
        <Image
          source={avatar.source}
          contentFit="cover"
          contentPosition={contentPositionOf(avatar)}
          cachePolicy="memory-disk"
          recyclingKey={referenteId}
          style={{ width: size, height: size }}
        />
      ) : foto !== null && foto !== fotoFallida ? (
        <Image
          source={{ uri: foto }}
          contentFit="cover"
          contentPosition="top" // casi todas son retratos: así no se corta la cara
          cachePolicy="memory-disk"
          recyclingKey={foto}
          transition={150}
          onError={() => setFotoFallida(foto)}
          style={{ width: size, height: size }}
        />
      ) : (
        <Text style={{ fontSize: size * 0.36, fontWeight: '700', color: readableOn(color) }}>{iniciales}</Text>
      )}
    </View>
  );
}
