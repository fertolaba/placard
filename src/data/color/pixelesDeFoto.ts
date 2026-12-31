import { AlphaType, ColorType, Skia } from '@shopify/react-native-skia';

/**
 * Los píxeles (RGBA) de una foto reducida a `lado` × `lado`: rápido y liviano. null si no se pudo leer. Usa Skia, que viene en Expo
 * Go: se importa solo desde archivos ".native".
 */
export async function pixelesDeFoto(photoUri: string, lado: number): Promise<Uint8Array | null> {
  const data = await Skia.Data.fromURI(photoUri);
  const image = Skia.Image.MakeImageFromEncoded(data);
  if (!image) return null;

  // Se dibuja la foto reducida en una superficie chica y se leen sus píxeles.
  const surface = Skia.Surface.MakeOffscreen(lado, lado);
  if (!surface) return null;
  surface
    .getCanvas()
    .drawImageRect(image, Skia.XYWHRect(0, 0, image.width(), image.height()), Skia.XYWHRect(0, 0, lado, lado), Skia.Paint());
  surface.flush();
  const pixels = surface.makeImageSnapshot().readPixels(0, 0, {
    width: lado,
    height: lado,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  });
  return pixels instanceof Uint8Array ? pixels : null;
}
