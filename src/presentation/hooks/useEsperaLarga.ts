import { useEffect, useState } from 'react';

const ESPERA_LARGA_MS = 12_000;

/** Si lo que se está esperando ya tarda: recién ahí se avisa que puede ser hasta un minuto. */
export function useEsperaLarga(esperando: boolean): boolean {
  const [tarda, setTarda] = useState(false);
  if (!esperando && tarda) setTarda(false); // la próxima espera arranca de cero

  useEffect(() => {
    if (!esperando) return;
    const timer = setTimeout(() => setTarda(true), ESPERA_LARGA_MS);
    return () => clearTimeout(timer);
  }, [esperando]);

  return esperando && tarda;
}
