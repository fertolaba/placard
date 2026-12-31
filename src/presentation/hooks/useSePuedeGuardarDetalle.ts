import { useEffect, useState } from 'react';
import { container } from '../../core/di/container';

/** Si la base tiene dónde guardar qué prenda es exactamente y la tela. Mientras no se sabe, o si no se pudo saber, es false. */
export function useSePuedeGuardarDetalle(): boolean {
  const [puede, setPuede] = useState(false);
  useEffect(() => {
    let cancelled = false;
    container.sePuedeGuardarDetalle
      .execute()
      .then((respuesta) => {
        if (!cancelled) setPuede(respuesta);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return puede;
}
