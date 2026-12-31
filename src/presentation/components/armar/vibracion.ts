import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/** La vibración suave al cambiar de prenda. En la web, nada: expo-haptics usaría navigator.vibrate. */
export function vibrarSuave(): void {
  if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => undefined);
}
