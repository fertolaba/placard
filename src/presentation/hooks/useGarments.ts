import { useEffect, useState } from 'react';
import { container } from '../../core/di/container';
import type { Garment, GarmentCategory } from '../../domain/entities/Garment';
import type { Season } from '../../domain/entities/Season';
import { useDataVersion } from '../state/dataVersion';

export type CategoryFilterValue = GarmentCategory | 'todo';
export type SeasonFilterValue = Season | 'todas';
type Status = 'loading' | 'ready' | 'error';

/** Identifica una combinación de filtros: sirve para saber a qué filtro corresponden las prendas cargadas. */
export function garmentsFilterKey(category: CategoryFilterValue, season: SeasonFilterValue = 'todas'): string {
  return `${category}|${season}`;
}

export function useGarments(category: CategoryFilterValue, season: SeasonFilterValue = 'todas') {
  const [garments, setGarments] = useState<Garment[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [reloadKey, setReloadKey] = useState(0);
  const [loadedKey, setLoadedKey] = useState<string | null>(null); // filtro al que corresponden garments/status
  const dataVersion = useDataVersion();

  useEffect(() => {
    let cancelled = false; // evita pisar datos si el usuario cambia de filtro rápido
    // Si ya hay datos en pantalla, se dejan hasta que lleguen los nuevos (evita el parpadeo al deslizar).
    setStatus((current) => (current === 'ready' ? current : 'loading'));
    container.getGarments
      .execute({
        category: category === 'todo' ? undefined : category,
        season: season === 'todas' ? undefined : season,
      })
      .then((result) => {
        if (cancelled) return;
        setGarments(result);
        setStatus('ready');
        setLoadedKey(garmentsFilterKey(category, season));
      })
      .catch(() => {
        if (cancelled) return;
        setStatus('error');
        setLoadedKey(garmentsFilterKey(category, season));
      });
    return () => {
      cancelled = true;
    };
  }, [category, season, reloadKey, dataVersion]);

  return { garments, status, loadedKey, reload: () => setReloadKey((key) => key + 1) };
}