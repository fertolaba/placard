import { useCallback, useEffect, useState } from 'react';

const AVISO_MS = 4000;

/** Un aviso corto que se va solo. Con el mismo texto dos veces seguidas, vuelve a aparecer (`vez` cambia). */
export function useAviso() {
  const [aviso, setAviso] = useState<{ texto: string; vez: number } | null>(null);
  useEffect(() => {
    if (!aviso) return;
    const timer = setTimeout(() => setAviso(null), AVISO_MS);
    return () => clearTimeout(timer);
  }, [aviso]);

  const avisar = useCallback((texto: string) => setAviso((anterior) => ({ texto, vez: (anterior?.vez ?? 0) + 1 })), []);
  return { aviso, avisar };
}
