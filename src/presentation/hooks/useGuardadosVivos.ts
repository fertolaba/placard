import { useEffect, useMemo } from 'react';
import { tienePrendaViva } from '../../domain/services/guardadosVivos';
import { notifyDataChanged } from '../state/dataVersion';
import { limpiarGuardados, useSavedOutfits } from '../state/savedOutfits';
import { useGarments } from './useGarments';

/**
 * Los guardados junto con el placard. Outfits, Guardados y el globito de la pestaña sacan de acá el número que muestran, así siempre es el mismo.
 * - `saved`: todos los escritos, también los que se quedaron sin prendas.
 * - `vivos`: los que se ven, porque les queda alguna.
 * - `total`: cuántos son. null mientras no se conoce el placard: todavía no se sabe a cuáles les queda alguna.
 */
export function useGuardadosVivos() {
  const saved = useSavedOutfits();
  const { garments, status } = useGarments('todo');
  const wardrobe = useMemo(() => new Map(garments.map((garment) => [garment.id, garment])), [garments]);
  const vivos = useMemo(() => saved.filter((outfit) => tienePrendaViva(outfit, wardrobe)), [saved, wardrobe]);
  const hayPlacard = status === 'ready' || garments.length > 0; // si falla una relectura, se sigue con la ropa que ya estaba

  // Solo avisa que puede haber algo para borrar: cuáles se borran lo decide `limpiarGuardados` con su propia lectura, porque esta ropa
  // puede ser de antes. `garments` está para que pruebe de nuevo con cada carga, si la anterior falló.
  const sobran = status === 'ready' && garments.length > 0 && vivos.length < saved.length;
  useEffect(() => {
    if (sobran) void limpiarGuardados();
  }, [sobran, garments]);

  return { saved, vivos, total: hayPlacard ? vivos.length : null, wardrobe, garments, status, reload: notifyDataChanged }; // vuelven a leer todos: el número no puede quedar distinto
}
