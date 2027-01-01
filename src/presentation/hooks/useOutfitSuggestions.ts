import { useCallback, useEffect, useState } from 'react';
import { container } from '../../core/di/container';
import type { Outfit } from '../../domain/entities/Outfit';
import { NO_PREFERENCES, type OutfitPreferences } from '../../domain/services/outfitPreferences';
import { useDataVersion } from '../state/dataVersion';

type Status = 'loading' | 'ready' | 'error';

/** El resultado de una carga, marcado con la carga que lo pidió: mientras no llega el de la carga actual, se está cargando. */
interface Loaded {
  request: string;
  outfits: Outfit[];
  preferences: OutfitPreferences;
  status: Exclude<Status, 'loading'>;
}

const NO_OUTFITS: Outfit[] = [];

/**
 * Las ideas del mazo por color. Se vuelven a pedir si cambian las prendas (dataVersion) o con `reload`; registrar un
 * swipe no las vuelve a pedir: el aprendizaje se nota en la próxima carga, sin reordenar lo que se está mirando.
 * Mientras carga y si falla, quedan las ideas anteriores.
 *
 * `preferences` es lo aprendido con lo que se armaron, para que "Por estilo" desempate igual. null = todavía no terminó la primera carga.
 */
export function useOutfitSuggestions(limit: number) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const dataVersion = useDataVersion();
  const request = `${limit}|${reloadKey}|${dataVersion}`;

  useEffect(() => {
    let cancelled = false;
    container.suggestOutfits
      .conLoAprendido(limit)
      .then(({ outfits, preferences }) => {
        if (!cancelled) setLoaded({ request, outfits, preferences, status: 'ready' });
      })
      .catch(() => {
        if (cancelled) return;
        setLoaded((previous) => ({
          request,
          outfits: previous?.outfits ?? NO_OUTFITS,
          preferences: previous?.preferences ?? NO_PREFERENCES,
          status: 'error',
        }));
      });
    return () => {
      cancelled = true;
    };
  }, [limit, request]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  const status: Status = loaded?.request === request ? loaded.status : 'loading';
  return { outfits: loaded?.outfits ?? NO_OUTFITS, preferences: loaded?.preferences ?? null, status, reload };
}
