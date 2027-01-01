import type { OpcionesParaPrenda } from '../../domain/services/combinarPrenda';
import { combinaConFrase, loQueFalta, NADA_LE_VA } from '../combinar/frases';
import { faseDeCombinar, opcionEnVoz, opcionesALaVista, type OpcionALaVista } from '../combinar/opciones';

export const YA_ESTA = 'Ya está en tu placard';
const MINIATURAS = 3;

export interface RecienCargadaALaVista {
  frase: string | null;
  miniaturas: readonly { opcion: OpcionALaVista; enVoz: string }[];
  boton: 'combinar' | 'armar' | null; // null = le falta ropa: lo que sirve es cargar otra prenda
}

/** Un accesorio todavía no se combina: alcanza con saber que se guardó. */
export const SOLO_GUARDADA: RecienCargadaALaVista = { frase: null, miniaturas: [], boton: null };

/** Qué se muestra de una prenda recién cargada. null = se está calculando, o no se pudo: lo demás anda igual. */
export function recienCargadaALaVista(opciones: OpcionesParaPrenda | null): RecienCargadaALaVista {
  if (!opciones) return { frase: null, miniaturas: [], boton: 'combinar' };
  const fase = faseDeCombinar(opciones, 'ready');
  if (fase === 'falta-ropa') return { frase: loQueFalta(opciones), miniaturas: [], boton: null };
  if (fase === 'nada-combina') return { frase: NADA_LE_VA, miniaturas: [], boton: 'armar' };
  const primeras = opcionesALaVista(opciones).slice(0, MINIATURAS);
  return {
    frase: combinaConFrase(opciones),
    miniaturas: primeras.map((opcion, lugar) => ({ opcion, enVoz: opcionEnVoz(opcion, lugar, primeras.length) })),
    boton: 'combinar',
  };
}
