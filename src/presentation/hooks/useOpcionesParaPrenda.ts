import { useCallback, useEffect, useState } from 'react';
import { container } from '../../core/di/container';
import type { OpcionesParaPrenda } from '../../domain/services/combinarPrenda';
import { useDataVersion } from '../state/dataVersion';

type Status = 'loading' | 'ready' | 'notFound' | 'error';

/** El resultado de una carga, marcado con la carga que lo pidió: mientras no llega el de la carga actual, se está cargando. */
interface Loaded {
  id: string;
  request: string;
  opciones: OpcionesParaPrenda | null;
  status: Exclude<Status, 'loading'>;
}

/**
 * Con qué combinar una prenda. Se vuelve a calcular si cambia el placard (dataVersion) o con `reload`. Mientras tanto, y si falla,
 * quedan las opciones anteriores de esa misma prenda.
 */
export function useOpcionesParaPrenda(id: string) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const dataVersion = useDataVersion();
  const request = `${id}|${reloadKey}|${dataVersion}`;

  useEffect(() => {
    let cancelled = false;
    container.combinarPrenda
      .execute(id)
      .then((opciones) => {
        if (!cancelled) setLoaded({ id, request, opciones, status: opciones ? 'ready' : 'notFound' });
      })
      .catch(() => {
        if (!cancelled) setLoaded((previous) => ({ id, request, opciones: previous?.id === id ? previous.opciones : null, status: 'error' }));
      });
    return () => {
      cancelled = true;
    };
  }, [id, request]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  const status: Status = loaded?.request === request ? loaded.status : 'loading';
  return { opciones: loaded?.id === id ? loaded.opciones : null, status, reload };
}
