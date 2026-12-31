import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';

/** En la web no hay menú de compartir con archivos: el botón no aparece. El celular usa compartirImagen.native.ts. */
export const SE_PUEDE_COMPARTIR: boolean = false;

export async function compartirImagen(vista: RefObject<ComponentRef<typeof View> | null>, sigue: () => boolean): Promise<void> {
  void [vista, sigue];
  throw new Error('Compartir una imagen solo funciona en el celular.');
}
