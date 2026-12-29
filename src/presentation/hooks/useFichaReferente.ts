import { useCallback, useEffect, useState } from 'react';
import { container } from '../../core/di/container';
import type { Referente } from '../../domain/entities/Referente';
import type { MotivoReferentes } from '../../domain/repositories/ReferenteCatalogRepository';
import { motivoDe } from '../referentes/mensajes';
import { useMisReferentes } from '../state/misReferentes';

/**
 * La ficha de un referente del buscador (id de Wikidata). Si ya está en "mis referentes" no se pide nada; si no, se
 * pide, y si nadie la pidió antes se arma en el momento (puede tardar hasta un minuto). Con id null no hace nada.
 * Mientras se arma, `referente` y `motivo` son null.
 */
export function useFichaReferente(id: string | null) {
  const mios = useMisReferentes();
  const propio = mios.find((referente) => referente.id === id);
  const agregado = propio !== undefined;

  // La última ficha vista se recuerda: al quitarla de "mis referentes" la pantalla sigue igual, sin volver a pedirla.
  const [vista, setVista] = useState<{ id: string; referente: Referente } | null>(null);
  if (id !== null && propio && vista?.referente !== propio) setVista({ id, referente: propio });
  const referente = propio ?? (vista && vista.id === id ? vista.referente : null);

  const [intento, setIntento] = useState(0);
  const [falla, setFalla] = useState<{ id: string; intento: number; motivo: MotivoReferentes } | null>(null);
  const pedido = referente ? null : id;

  useEffect(() => {
    if (pedido === null) return;
    let cancelled = false;
    container.getFichaReferente.execute(pedido).then(
      (ficha) => {
        if (!cancelled) setVista({ id: pedido, referente: ficha });
      },
      (error: unknown) => {
        if (!cancelled) setFalla({ id: pedido, intento, motivo: motivoDe(error) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [pedido, intento]);

  const reintentar = useCallback(() => setIntento((actual) => actual + 1), []);
  const motivo = pedido !== null && falla?.id === pedido && falla.intento === intento ? falla.motivo : null;
  return { referente, agregado, motivo, reintentar };
}
