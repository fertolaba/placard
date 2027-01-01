import type { Garment } from '../../domain/entities/Garment';
import type { Outfit } from '../../domain/entities/Outfit';
import { combinacionDeOutfit, leerCombinacion, type Combinacion, type LecturaDeCombinacion } from '../../domain/services/armarOutfit';
import type { OpcionesParaPrenda } from '../../domain/services/combinarPrenda';
import { nombreEnFrase } from './frases';
import { matchDe } from './match';

/** Una opción lista para mostrar. */
export interface OpcionALaVista {
  id: string; // el de su Outfit
  outfit: Outfit;
  combinacion: Combinacion;
  lectura: LecturaDeCombinacion;
  match: number | null; // de 0 a 100; null = las prendas chocan
  acompanan: readonly Garment[]; // las otras una o dos, de arriba hacia abajo
}

export function opcionesALaVista({ prenda, opciones }: OpcionesParaPrenda): OpcionALaVista[] {
  return opciones.flatMap((outfit) => {
    const combinacion = combinacionDeOutfit(outfit.garments);
    if (!combinacion) return [];
    const { arriba, abajo, calzado } = combinacion;
    const acompanan = [arriba, abajo, ...(calzado ? [calzado] : [])].filter(({ id }) => id !== prenda.id);
    return [{ id: outfit.id, outfit, combinacion, lectura: leerCombinacion(combinacion), match: matchDe(combinacion), acompanan }];
  });
}

/** El lugar de la que se estaba mirando. Si ya no está (cambió el placard), el de la primera. */
export const lugarDe = (opciones: readonly OpcionALaVista[], mirando: string | null): number =>
  Math.max(
    0,
    opciones.findIndex(({ id }) => id === mirando),
  );

export type FaseDeCombinar = 'cargando' | 'falla' | 'no-esta' | 'falta-ropa' | 'nada-combina' | 'opciones';

/** `leidas` son las últimas que se calcularon: si una relectura falla o está en camino, se siguen viendo esas. */
export function faseDeCombinar(leidas: OpcionesParaPrenda | null, status: 'loading' | 'ready' | 'notFound' | 'error'): FaseDeCombinar {
  if (!leidas) return status === 'notFound' ? 'no-esta' : status === 'error' ? 'falla' : 'cargando';
  if (leidas.opciones.length > 0) return 'opciones';
  return leidas.falta.length > 0 ? 'falta-ropa' : 'nada-combina';
}

const sinPunto = (texto: string) => texto.replace(/\.$/, '');
const conMayuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

/** Lo que lee VoiceOver: "Opción 1 de 5, la mejor. Remera verde, bermuda de jean clara, zapatillas verdes. Verde de arriba a abajo. …" */
export function opcionEnVoz({ combinacion, lectura }: OpcionALaVista, lugar: number, total: number): string {
  const { arriba, abajo, calzado } = combinacion;
  const cual = total === 1 ? 'La mejor' : `Opción ${lugar + 1} de ${total}${lugar === 0 ? ', la mejor' : ''}`;
  const prendas = [arriba, abajo, ...(calzado ? [calzado] : [])].map(nombreEnFrase).join(', ');
  return `${[cual, conMayuscula(prendas), lectura.titulo, lectura.detalle, ...(lectura.aviso ? [lectura.aviso] : [])].map(sinPunto).join('. ')}.`;
}
