import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { container } from '../../core/di/container';
import type { Referente, ResultadoReferente } from '../../domain/entities/Referente';
import type { ReferenteReciente } from '../../domain/entities/ReferenteReciente';
import { conocidosDelBuscador } from '../../domain/services/resultadosReferentes';
import { useAuth } from '../auth/AuthProvider';
import { crearBuscador } from '../referentes/buscador';
import { useMisReferentes } from '../state/misReferentes';

const NADIE: { artistas: readonly ResultadoReferente[]; cargadosAMano: readonly Referente[] } = { artistas: [], cargadosAMano: [] };

/**
 * El buscador de referentes para una pantalla: los de la lista de artistas y los que la cuenta tiene en Inspiración o en
 * Recientes se ven al instante, y los de internet se suman (ver crearBuscador).
 */
export function useBuscarReferentes(recientes: readonly ReferenteReciente[]) {
  const [buscador] = useState(() => crearBuscador((consulta, signal) => container.buscarReferentes.execute(consulta, signal)));
  const [texto, setTexto] = useState('');
  const estado = useSyncExternalStore(buscador.suscribir, buscador.estado, buscador.estado);

  const sex = useAuth().user?.sex ?? null;
  const agregados = useMisReferentes();
  const [deLaApp, setDeLaApp] = useState(NADIE);

  // Una vez, al abrir la pantalla: vienen con la app. Si algo fallara no se avisa, y se busca igual en internet.
  useEffect(() => {
    let cancelled = false;
    Promise.all([container.getArtistas.execute(), container.getReferentes.execute()]).then(
      ([artistas, cargadosAMano]) => {
        if (!cancelled) setDeLaApp({ artistas, cargadosAMano });
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    buscador.conocer(conocidosDelBuscador({ ...deLaApp, agregados, recientes }, sex));
  }, [buscador, deLaApp, agregados, recientes, sex]);

  const escribir = useCallback(
    (siguiente: string) => {
      setTexto(siguiente);
      buscador.escribir(siguiente);
    },
    [buscador],
  );

  const { buscarYa, reintentar, apoyarElDedo, valeElToque } = buscador;
  return { ...estado, texto, escribir, buscarYa, reintentar, apoyarElDedo, valeElToque };
}
