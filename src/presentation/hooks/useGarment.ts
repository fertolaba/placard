import { useCallback, useEffect, useState } from 'react';
import { container } from '../../core/di/container';
import type { Garment } from '../../domain/entities/Garment';
import { escucharNombre } from '../state/modeloDeCalzado';

type Status = 'loading' | 'ready' | 'notFound' | 'error';

/** El resultado de una carga, marcado con la que lo pidió: mientras no llega el de la carga actual, se está cargando. */
interface Loaded {
  request: string;
  garment: Garment | null;
  status: Exclude<Status, 'loading'>;
}

/**
 * Carga una prenda por su id. Se carga una sola vez, aunque cambie el placard: así, al borrarla, la pantalla no parpadea. Lo único que se
 * sigue es el nombre, que en un calzado puede cambiar solo. `reload` es para cuando falló.
 */
export function useGarment(id: string | undefined) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const request = `${id}|${reloadKey}`;

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    let nombre: string | null = null; // si cambió mientras se cargaba, lo que llega puede tener el de antes
    const conNombre = (garment: Garment | null) => (garment && nombre !== null ? { ...garment, name: nombre } : garment);
    const dejarDeEscuchar = escucharNombre(id, (nuevo) => {
      nombre = nuevo;
      setLoaded((actual) => actual && { ...actual, garment: conNombre(actual.garment) });
    });
    container.getGarment
      .execute(id)
      .then((garment) => {
        if (!cancelled) setLoaded({ request, garment: conNombre(garment), status: garment ? 'ready' : 'notFound' });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ request, garment: null, status: 'error' });
      });
    return () => {
      cancelled = true;
      dejarDeEscuchar();
    };
  }, [id, request]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  if (!id) return { garment: null, status: 'notFound' as const, reload };
  const current = loaded?.request === request ? loaded : null;
  return { garment: current?.garment ?? null, status: current?.status ?? ('loading' as const), reload };
}
