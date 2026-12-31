import { useEffect, useState } from 'react';

const ESPERA_LARGA_MS = 12_000;

/**
 * Si lo que se está esperando ya tarda: recién ahí se avisa que puede ser hasta un minuto. Con un tiempo corto sirve para lo
 * contrario: no mostrar la espera si termina enseguida.
 */
export function useEsperaLarga(esperando: boolean, desdeMs = ESPERA_LARGA_MS): boolean {
  const [tarda, setTarda] = useState(false);
  if (!esperando && tarda) setTarda(false); // la próxima espera arranca de cero

  useEffect(() => {
    if (!esperando) return;
    const timer = setTimeout(() => setTarda(true), desdeMs);
    return () => clearTimeout(timer);
  }, [esperando, desdeMs]);

  return esperando && tarda;
}
