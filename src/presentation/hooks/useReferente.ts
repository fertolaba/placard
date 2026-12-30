import { useEffect, useMemo, useState } from 'react';
import { container } from '../../core/di/container';
import { esIdDeWikidata, type Referente } from '../../domain/entities/Referente';
import { aplicarVersion } from '../../domain/services/versionReferente';
import { misReferentesSnapshot } from '../state/misReferentes';
import { useVersionDe } from '../state/versionesReferente';

/** Los cargados a mano salen de la lista; los del buscador, de "mis referentes" o de su ficha (que ya quedó en memoria). */
async function buscarPorId(id: string): Promise<Referente | null> {
  const referentes = esIdDeWikidata(id) ? misReferentesSnapshot() : await container.getReferentes.execute();
  const referente = referentes.find((candidato) => candidato.id === id);
  if (referente) return referente;
  return esIdDeWikidata(id) ? container.getFichaReferente.execute(id) : null;
}

/**
 * Un referente por id, cargado a mano o del buscador (sin el match con el placard), con el estilo de la versión de la cuenta si
 * tiene. null mientras carga, si no existe o sin id.
 */
export function useReferente(id: string | null): Referente | null {
  const version = useVersionDe(esIdDeWikidata(id) ? id : null);
  const [loaded, setLoaded] = useState<{ id: string; referente: Referente | null } | null>(null);

  useEffect(() => {
    if (id === null) return;
    let cancelled = false;
    buscarPorId(id)
      .then((referente) => {
        if (!cancelled) setLoaded({ id, referente });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ id, referente: null }); // sin referente, el look se arma sin su filtro
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const original = id !== null && loaded?.id === id ? loaded.referente : null;
  return useMemo(() => original && aplicarVersion(original, version), [original, version]);
}
