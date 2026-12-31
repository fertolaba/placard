import { useMemo, useState } from 'react';
import type { Garment } from '../../domain/entities/Garment';
import type { PrendaDeFoto } from '../../domain/entities/PrendaDeFoto';
import { combinaciones } from '../../domain/services/recrearLook';
import { cambiarPrenda, lookArmado, otraCombinacion, RECIEN_ABIERTA } from '../referentes/tuVersion';

/** El look de una foto armado con el placard, con lo que la persona fue cambiando. Sin prendas de la foto, `look` es null. */
export function useTuVersion(prendas: readonly PrendaDeFoto[], placard: readonly Garment[]) {
  const [armado, setArmado] = useState(RECIEN_ABIERTA);
  const opciones = useMemo(() => (prendas.length > 0 ? combinaciones(prendas, placard) : []), [prendas, placard]);
  const look = useMemo(() => lookArmado(prendas, placard, opciones, armado), [prendas, placard, opciones, armado]);

  return {
    look,
    propuesto: opciones[0] ?? null,
    /** Para VoiceOver: cuál de las que propone la app se está viendo. null = hay una sola, o la persona ya la cambió. */
    combinacion: opciones.length > 1 && !armado.elecciones ? { numero: Math.min(armado.indice, opciones.length - 1) + 1, de: opciones.length } : null,
    cambiar: (indice: number, garmentId: string) => {
      if (look) setArmado(cambiarPrenda(armado, look, indice, garmentId));
    },
    /** false = no hay otra para mostrar. */
    probarOtra: (): boolean => {
      const siguiente = look && otraCombinacion(opciones, look, armado);
      if (siguiente) setArmado(siguiente);
      return Boolean(siguiente);
    },
  };
}
