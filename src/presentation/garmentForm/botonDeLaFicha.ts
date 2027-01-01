import type { GarmentCategory, Subtipo } from '../../domain/entities/Garment';
import { conQueCombina } from './nombreDePrenda';

export type Ocupada = 'guardando' | 'borrando';

export interface BotonDeLaFicha {
  accion: 'guardar' | 'combinar';
  texto: string;
  apagado: boolean;
}

interface Estado {
  category: GarmentCategory; // la de la prenda guardada
  subtipo: Subtipo | undefined; // el de la prenda guardada
  cambios: boolean;
  analizando: boolean;
  ocupada: Ocupada | null;
}

/** El botón fijo de la ficha: "¿Con qué la combino?" o, si hay cambios sin guardar, "Guardar cambios". */
export function botonDeLaFicha({ category, subtipo, cambios, analizando, ocupada }: Estado): BotonDeLaFicha {
  if (ocupada) return { accion: 'guardar', texto: ocupada === 'guardando' ? 'Guardando…' : 'Borrando…', apagado: true };
  if (category === 'accesorio' && !cambios) return { accion: 'guardar', texto: 'Guardar cambios', apagado: true }; // todavía no se combina
  return cambios
    ? { accion: 'guardar', texto: 'Guardar cambios', apagado: analizando }
    : { accion: 'combinar', texto: conQueCombina(subtipo), apagado: analizando };
}
