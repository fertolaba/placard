import { useEffect, useMemo, useState } from 'react';
import { container } from '../../core/di/container';
import type { MatchReferente, Referente } from '../../domain/entities/Referente';
import { calcularMatch } from '../../domain/services/calcularMatch';
import { referentesDeInspiracion } from '../../domain/services/referentesParaPerfil';
import { aplicarVersion } from '../../domain/services/versionReferente';
import { useAuth } from '../auth/AuthProvider';
import { reintentarMisReferentes, useMisReferentes } from '../state/misReferentes';
import { reintentarVersiones, useVersiones } from '../state/versionesReferente';
import { useGarments } from './useGarments';

type Status = 'loading' | 'ready' | 'error';

export interface ReferenteConMatch {
  referente: Referente;
  match: MatchReferente;
}

/**
 * Los referentes que corresponden al perfil, con su match contra el placard. Lo usan la lista, los destacados,
 * el detalle y los guardados: filtrar acá evita que se cuele un referente en cualquiera de ellos.
 * Se recalcula cuando cambian las prendas o el sexo del perfil.
 * Los que sumó la persona desde el buscador se agregan cuando llegan: no cambian `status`, así que si no se pueden leer
 * (sin internet, o la base todavía no está lista) la lista es la de siempre. Si la cuenta armó su versión de alguno, se ve
 * esa, y el match sale de sus prendas.
 */
export function useReferentes() {
  const [referentes, setReferentes] = useState<Referente[]>([]);
  const [referentesStatus, setReferentesStatus] = useState<Status>('loading');
  const [reloadKey, setReloadKey] = useState(0);
  const { garments, status: garmentsStatus, reload: reloadGarments } = useGarments('todo');
  const sex = useAuth().user?.sex ?? null;
  const agregados = useMisReferentes();
  const versiones = useVersiones();

  useEffect(() => {
    let cancelled = false;
    container.getReferentes
      .execute()
      .then((result) => {
        if (cancelled) return;
        setReferentes(result);
        setReferentesStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setReferentesStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const items = useMemo<ReferenteConMatch[]>(
    () =>
      referentesDeInspiracion(referentes, agregados, sex).map((original) => {
        const referente = aplicarVersion(original, versiones.get(original.id));
        return { referente, match: calcularMatch(referente, garments) };
      }),
    [referentes, agregados, versiones, garments, sex],
  );

  const status: Status =
    referentesStatus === 'error' || garmentsStatus === 'error'
      ? 'error'
      : referentesStatus === 'ready' && garmentsStatus === 'ready'
        ? 'ready'
        : 'loading';

  return {
    items,
    garments,
    status,
    reload: () => {
      setReferentesStatus('loading');
      setReloadKey((key) => key + 1);
      reloadGarments();
      reintentarMisReferentes();
      reintentarVersiones();
    },
  };
}
