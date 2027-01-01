import { FlipType, ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { Orientacion } from '../../domain/services/orientacion';
import { extensionOf } from '../photos/photoRefs';

/** A simple vista es igual a la original, y a calidad 1 una foto de la cámara puede pasarse de los 10 MB que acepta la nube. */
const CALIDAD = 0.92;

/** PNG y WEBP pueden tener el fondo transparente: quedan como están. Lo demás (también HEIC, que no se puede escribir) va en JPEG. */
const FORMATOS: Record<string, SaveFormat> = { png: SaveFormat.PNG, webp: SaveFormat.WEBP };

/** Escribe una copia orientada de `archivo`, con un solo guardado. El formato sale de `original`: el archivo puede ser una copia temporal. */
export async function orientarArchivo(archivo: string, { espejada, giros }: Orientacion, original: string): Promise<string> {
  const edicion = ImageManipulator.manipulate(archivo);
  try {
    if (espejada) edicion.flip(FlipType.Horizontal);
    if (giros !== 0) edicion.rotate(90 * giros);
    const foto = await edicion.renderAsync();
    try {
      return (await foto.saveAsync({ format: FORMATOS[extensionOf(original)] ?? SaveFormat.JPEG, compress: CALIDAD })).uri;
    } finally {
      foto.release();
    }
  } finally {
    edicion.release(); // cada una ocupa decenas de MB sin comprimir: no se espera a que las junte el recolector
  }
}
