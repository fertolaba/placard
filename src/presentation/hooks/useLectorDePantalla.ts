import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** Si VoiceOver (o TalkBack) está prendido. */
export function useLectorDePantalla(): boolean {
  const [prendido, setPrendido] = useState(false);
  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isScreenReaderEnabled()
      .then((esta) => {
        if (!cancelled) setPrendido(esta);
      })
      .catch(() => undefined);
    const aviso = AccessibilityInfo.addEventListener('screenReaderChanged', setPrendido);
    return () => {
      cancelled = true;
      aviso.remove();
    };
  }, []);
  return prendido;
}
