import { useCallback, useEffect, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import { container } from '../../core/di/container';
import { useLectorDePantalla } from './useLectorDePantalla';

/**
 * Si la carta tiene que moverse para enseñar el gesto, y cómo avisar que ya no hace falta: terminó, la tocaron o decidieron una idea.
 * Con "Reducir movimiento" o VoiceOver no se hace, y tampoco cuenta como visto.
 */
export function useEnsenarGesto(sePuede: boolean): [boolean, () => void] {
  const [falta, setFalta] = useState(false);
  const conLector = useLectorDePantalla();
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    let cancelled = false;
    void container.gestoDelMazo.falta().then((next) => {
      if (!cancelled) setFalta(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const yaSabe = useCallback(() => {
    if (!falta) return;
    setFalta(false);
    void container.gestoDelMazo.anotar();
  }, [falta]);
  return [falta && sePuede && !conLector && !reducedMotion, yaSabe];
}
