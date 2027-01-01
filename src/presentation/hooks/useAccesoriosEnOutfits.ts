import { useCallback, useEffect, useState } from 'react';
import { container } from '../../core/di/container';

/** El interruptor "Accesorios" del mazo. null mientras se lee la elección: así no aparecen y se van al abrir la pantalla. */
export function useAccesoriosEnOutfits(): [boolean | null, (mostrar: boolean) => void] {
  const [mostrar, setMostrar] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    container.getAccesoriosEnOutfits
      .execute()
      .catch(() => true) // si no se puede leer, arranca prendido
      .then((elegido) => {
        if (!cancelled) setMostrar(elegido);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const cambiar = useCallback((next: boolean) => {
    setMostrar(next);
    container.setAccesoriosEnOutfits.execute(next).catch(() => undefined); // si falla el guardado, igual se aplica en esta sesión
  }, []);
  return [mostrar, cambiar];
}
