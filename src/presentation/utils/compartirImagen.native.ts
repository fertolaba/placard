import { ImageFormat, makeImageFromView } from '@shopify/react-native-skia';
import { File, Paths } from 'expo-file-system';
import type { ComponentRef, RefObject } from 'react';
import { Platform, Share, type View } from 'react-native';

/** El menú de compartir que trae React Native acepta archivos solo en iPhone: en Android manda nada más que texto. */
export const SE_PUEDE_COMPARTIR = Platform.OS === 'ios';

const CALIDAD = 92;

/**
 * Saca una foto de lo que está dibujado en esa vista y abre el menú de compartir del teléfono. La vista tiene que estar montada,
 * con las imágenes ya cargadas y con collapsable={false}; puede estar tapada por otra. Lanza un error si no se pudo. `sigue` se mira
 * antes de abrir el menú: si mientras tanto se cerró la pantalla, no aparece sobre otra.
 */
export async function compartirImagen(vista: RefObject<ComponentRef<typeof View> | null>, sigue: () => boolean): Promise<void> {
  // Sin esto, Skia busca una vista que no existe y en iPhone eso cierra la app.
  if (!vista.current) throw new Error('La imagen para compartir no está montada.');
  const imagen = await makeImageFromView(vista as RefObject<never>);
  if (!imagen) throw new Error('No se pudo capturar la imagen.');
  const archivo = new File(Paths.cache, `mi-look-${Date.now().toString(36)}.jpg`);
  try {
    await archivo.write(imagen.encodeToBytes(ImageFormat.JPEG, CALIDAD));
    if (sigue()) await Share.share({ url: archivo.uri });
  } finally {
    imagen.dispose();
    if (archivo.exists) archivo.delete();
  }
}
