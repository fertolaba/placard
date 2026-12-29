import { useCallback, useState, useSyncExternalStore } from 'react';
import { container } from '../../core/di/container';
import { crearBuscador } from '../referentes/buscador';

/** El buscador de referentes para una pantalla: el texto se ve al instante y la búsqueda espera (ver crearBuscador). */
export function useBuscarReferentes() {
  const [buscador] = useState(() => crearBuscador((consulta) => container.buscarReferentes.execute(consulta)));
  const [texto, setTexto] = useState('');
  const estado = useSyncExternalStore(buscador.suscribir, buscador.estado, buscador.estado);

  const escribir = useCallback(
    (siguiente: string) => {
      setTexto(siguiente);
      buscador.escribir(siguiente);
    },
    [buscador],
  );

  return { ...estado, texto, escribir, buscarYa: buscador.buscarYa, reintentar: buscador.reintentar };
}
