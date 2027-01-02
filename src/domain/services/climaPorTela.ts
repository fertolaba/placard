import type { Material } from '../entities/Garment';
import type { Season } from '../entities/Season';
import type { SleeveLength } from './CategoryDetector';

/** Qué tan gruesa se ve la tela en la foto. Solo sirve para proponer el clima: no se guarda ni se muestra. */
export const GROSORES = ['fina', 'media', 'gruesa'] as const;
export type Grosor = (typeof GROSORES)[number];

export const isGrosor = (value: unknown): value is Grosor => typeof value === 'string' && (GROSORES as readonly string[]).includes(value);

export interface TelaVista {
  material: Material | null; // null = no se distingue
  grosor: Grosor | null; // null = no se distingue: se toma como "media"
  manga: SleeveLength;
}

/** Abrigan más que un algodón del mismo grosor. */
const ABRIGADAS: readonly (Material | null)[] = ['cuero', 'gamuza', 'corderoy'];

/** Sin mangas o de manga corta. Un técnico grueso es acolchado (un chaleco): no es la tela deportiva de verano. */
function conBrazosAlAire(material: Material | null, grosor: Grosor, sinMangas: boolean): Season[] {
  if (material === 'frisa' || material === 'lana') return ['entretiempo'];
  if (grosor === 'gruesa' && (material === 'punto' || material === 'tecnico' || ABRIGADAS.includes(material))) return ['entretiempo'];
  if (material === 'tecnico' || (sinMangas && grosor !== 'gruesa')) return ['verano'];
  if (grosor === 'fina' && material !== 'punto') return ['verano']; // un tejido fino abriga más que una tela fina
  return ABRIGADAS.includes(material) ? ['entretiempo'] : ['verano', 'entretiempo'];
}

/** De manga larga. Un técnico grueso es un abrigo acolchado. */
function conMangaLarga(material: Material | null, grosor: Grosor): Season[] {
  if (material === 'lana' || (material === 'tecnico' && grosor === 'gruesa')) return ['invierno'];
  if (material === 'frisa' || ABRIGADAS.includes(material)) return ['entretiempo', 'invierno'];
  // Una tela gruesa que no está en la lista suele ser peluche o polar.
  if (grosor === 'gruesa' && (material === 'punto' || material === null)) return ['entretiempo', 'invierno'];
  return grosor === 'fina' && material !== 'punto' ? ['verano', 'entretiempo'] : ['entretiempo'];
}

/**
 * En qué épocas se usa una prenda de arriba: lo deciden la tela y su grosor, y después la manga. Nunca el tipo de prenda: una chomba
 * puede ser de verano o de entretiempo. La IA solo informa lo que ve; así la misma prenda no cambia de clima entre una foto y otra.
 */
export function climaPorTela({ material, grosor, manga }: TelaVista): Season[] {
  const cuanto = grosor ?? 'media';
  return manga === 'larga' ? conMangaLarga(material, cuanto) : conBrazosAlAire(material, cuanto, manga === 'sin_mangas');
}
