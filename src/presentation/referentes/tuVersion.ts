import type { Garment } from '../../domain/entities/Garment';
import type { Elecciones, LookRecreado, PrendaRecreada } from '../../domain/entities/LookRecreado';
import type { PrendaDeFoto } from '../../domain/entities/PrendaDeFoto';
import { eleccionesDe, elegirPrenda, recrearLook } from '../../domain/services/recrearLook';
import type { EstadoPrendas } from '../state/prendasDeFoto';

/** Lo que la persona fue tocando en "Tu versión". El look, el título y la cuenta salen siempre de acá. */
export interface Armado {
  indice: number; // cuál de las combinaciones que propone la app
  elecciones: Elecciones | null; // null = no cambió ninguna prenda
}

export const RECIEN_ABIERTA: Armado = { indice: 0, elecciones: null };

/** El look que se ve. null = todavía no hay con qué armarlo. Si cambió el placard, puede haber menos combinaciones que antes. */
export function lookArmado(
  prendas: readonly PrendaDeFoto[],
  placard: readonly Garment[],
  opciones: readonly LookRecreado[],
  { indice, elecciones }: Armado,
): LookRecreado | null {
  if (opciones.length === 0) return null;
  return elecciones ? recrearLook(prendas, placard, elecciones) : (opciones[indice] ?? opciones[0]);
}

/** Pone una prenda en un lugar. Las demás quedan como se ven. */
export function cambiarPrenda(armado: Armado, look: LookRecreado, indice: number, garmentId: string): Armado {
  if (look.prendas[indice]?.garment?.id === garmentId) return armado;
  return { ...armado, elecciones: elegirPrenda(eleccionesDe(look), indice, garmentId) };
}

const seVenIguales = (uno: LookRecreado, otro: LookRecreado) =>
  uno.prendas.every(({ garment }, indice) => garment?.id === otro.prendas[indice]?.garment?.id);

/** La combinación que sigue y, después de la última, otra vez la primera. null = no hay una distinta de la que se ve. */
export function otraCombinacion(opciones: readonly LookRecreado[], look: LookRecreado, { indice }: Armado): Armado | null {
  for (let paso = 1; paso <= opciones.length; paso++) {
    const siguiente = (indice + paso) % opciones.length;
    if (!seVenIguales(opciones[siguiente], look)) return { indice: siguiente, elecciones: null };
  }
  return null;
}

export interface FilaDeLook {
  indice: number; // su lugar en la foto: con él se cambia la prenda
  recreada: PrendaRecreada;
}

/** Con el look lejos van en dos listas. Un reemplazo está en las dos: la prenda de la foto falta, y la tuya se puede usar. */
export function filasDelLook({ prendas, faltantes }: LookRecreado): { faltan: FilaDeLook[]; hay: FilaDeLook[]; todas: FilaDeLook[] } {
  const todas = prendas.map((recreada, indice) => ({ indice, recreada }));
  return {
    todas,
    faltan: todas.filter(({ recreada }) => faltantes.includes(recreada.original)),
    hay: todas.filter(({ recreada }) => recreada.garment !== null),
  };
}

/** Si en la foto va el botón "Recreá este look". Mientras se mira también: se puede entrar y esperar ahí. */
export const sePuedeRecrear = (estado: EstadoPrendas): boolean =>
  estado.fase === 'mirando' || (estado.fase === 'lista' && estado.prendas.length > 0);

export type PantallaDeTuVersion =
  | 'mirando'
  | 'falla'
  | 'no-disponible'
  | 'sin-ropa' // se miró y no se distingue
  | 'placard-cargando'
  | 'placard-falla'
  | 'placard-vacio'
  | 'lejos'
  | 'normal';

interface Situacion {
  estado: EstadoPrendas;
  placard: 'loading' | 'ready' | 'error';
  cuantas: number; // prendas en el placard
  look: LookRecreado | null; // el que se ve
  propuesto: LookRecreado | null; // el mejor que se puede armar
}

/**
 * Qué se ve debajo de las dos mitades. Primero manda la foto: sin saber qué lleva puesto no hay nada para comparar. Queda lejos si con
 * tu ropa no se llega a la mitad; si se llega y la persona prefiere otras prendas, su look se puede guardar igual.
 */
export function pantallaDeTuVersion({ estado, placard, cuantas, look, propuesto }: Situacion): PantallaDeTuVersion {
  if (estado.fase !== 'lista') return estado.fase;
  if (estado.prendas.length === 0) return 'sin-ropa';
  if (placard === 'error') return 'placard-falla';
  if (placard === 'loading' || !look) return 'placard-cargando';
  if (cuantas === 0) return 'placard-vacio';
  return look.resultado === 'lejos' && propuesto?.resultado === 'lejos' ? 'lejos' : 'normal';
}
