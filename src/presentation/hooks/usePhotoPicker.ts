import * as ImagePicker from 'expo-image-picker';
import { useCallback, useRef, useState } from 'react';
import { taparAvisos } from '../state/avisosDeTodaLaApp';

export type PhotoSource = 'camera' | 'library';

const OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsEditing: true, // deja recortar la foto en cuadrado
  aspect: [1, 1],
  quality: 0.7, // foto más liviana
};

/** Para sumar varias juntas: van enteras, porque el sistema solo deja recortar de a una. */
const VARIAS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsMultipleSelection: true,
  selectionLimit: 10,
  orderedSelection: true,
  quality: 0.7,
  // Al elegir varias, iOS entrega el HEIC original (pesado, y la mayoría de los navegadores no lo muestra): así las pasa a JPG.
  preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
};

const GALERIA_NO_ABRE = 'No pudimos abrir la galería. Probá de nuevo.';

export function usePhotoPicker() {
  const [error, setError] = useState<string | null>(null);
  const open = useRef(false); // con el selector ya abierto, un segundo toque no intenta abrir otro

  /** Abre la cámara o la galería. Devuelve la dirección de la foto, o null si se canceló o falló. */
  const pick = useCallback(async (source: PhotoSource): Promise<string | null> => {
    if (open.current) return null;
    open.current = true;
    setError(null);
    const destapar = taparAvisos(); // la cámara y la galería tapan la app
    // La galería no necesita permiso (el selector del sistema solo entrega lo que la persona elige): se abre directo.
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setError('Necesitamos permiso para usar la cámara. Podés activarlo en los Ajustes de tu iPhone.');
          return null;
        }
      }
      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(OPTIONS)
          : await ImagePicker.launchImageLibraryAsync(OPTIONS);
      if (result.canceled) return null;
      return result.assets[0]?.uri ?? null;
    } catch {
      setError(
        source === 'camera'
          ? 'No pudimos abrir la cámara. Probá de nuevo o elegí una foto de la galería.'
          : GALERIA_NO_ABRE,
      );
      return null;
    } finally {
      open.current = false;
      destapar();
    }
  }, []);

  /** Abre la galería para elegir varias. Devuelve sus direcciones: ninguna si se canceló, o el error para mostrar. */
  const pickMany = useCallback(async (): Promise<{ uris: string[]; error: string | null }> => {
    if (open.current) return { uris: [], error: null };
    open.current = true;
    const destapar = taparAvisos();
    try {
      const result = await ImagePicker.launchImageLibraryAsync(VARIAS);
      return { uris: result.canceled ? [] : result.assets.map(({ uri }) => uri), error: null };
    } catch {
      return { uris: [], error: GALERIA_NO_ABRE };
    } finally {
      open.current = false;
      destapar();
    }
  }, []);

  return { pick, pickMany, error };
}