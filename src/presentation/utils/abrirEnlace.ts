import * as WebBrowser from 'expo-web-browser';
import { Linking, Platform } from 'react-native'; // en la web, el de expo-linking no abre otra pestaña: reemplaza la app
import { enlaceSeguro } from '../referentes/fotoReferente';

/** Abre una página: en el teléfono, sin salir de la app; en la web, en otra pestaña. Solo https. */
export function abrirEnlace(url: string): void {
  if (enlaceSeguro(url) === null) return;
  const abrir: Promise<unknown> = Platform.OS === 'web' ? Linking.openURL(url) : WebBrowser.openBrowserAsync(url);
  abrir.catch(() => undefined); // si no se pudo abrir, la ficha sigue igual
}

/** Abre una dirección en su app si está instalada (el navegador de adentro no puede) o, si no, en el navegador. Devuelve si se pudo. */
export async function abrirAfuera(url: string): Promise<boolean> {
  if (enlaceSeguro(url) === null) return false;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
