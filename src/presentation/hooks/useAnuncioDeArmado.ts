import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/** Al pasar varias prendas seguidas se anuncia solo el último título. */
const ESPERA_MS = 700;

/**
 * VoiceOver dice el título nuevo cuando la combinación queda quieta, y no lo repite si es el mismo. Después de "Mezclar" dice además
 * qué prendas quedaron: cambiaron las tres filas y no se leyó ninguna. (En Android lo lee accessibilityLiveRegion.)
 */
export function useAnuncioDeArmado(titulo: string | null, prendas: string, mezclas: number): void {
  const dicho = useRef<{ titulo: string; mezclas: number } | null>(null);
  useEffect(() => {
    if (titulo === null) return;
    // El primero no se anuncia: al abrir, VoiceOver ya empieza a leer la pantalla.
    dicho.current ??= { titulo, mezclas };
    const timer = setTimeout(() => {
      const mezclo = dicho.current?.mezclas !== mezclas;
      if (!mezclo && dicho.current?.titulo === titulo) return;
      dicho.current = { titulo, mezclas };
      if (Platform.OS === 'ios') {
        AccessibilityInfo.announceForAccessibilityWithOptions(mezclo ? `${prendas}. ${titulo}` : titulo, { queue: true });
      }
    }, ESPERA_MS);
    return () => clearTimeout(timer);
  }, [titulo, prendas, mezclas]);
}
