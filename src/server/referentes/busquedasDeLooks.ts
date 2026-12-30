/** Qué se le pide al buscador de fotos para los looks de una persona. Cada búsqueda gasta una del cupo. Funciones puras. */
import type { ConsultaDeFotos, FotoEncontrada } from './buscadorDeFotos';
import type { PersonaPublica } from './contract';
import { nombreParaBuscar } from './titulosLooks';

/** Las dos páginas de Pinterest y, solo si de ahí salen pocas fotos, Google Imágenes. */
export type OrigenDeFotos = 'pinterest' | 'pinterest_2' | 'google';

export const ORIGENES: readonly OrigenDeFotos[] = ['pinterest', 'pinterest_2', 'google'];

/** Con menos fotos de Pinterest que estas se usa el respaldo. */
export const MIN_FOTOS_SIN_RESPALDO = 6;

export interface ResultadoDeBusqueda {
  origen: OrigenDeFotos;
  fotos: readonly FotoEncontrada[];
  corregida?: boolean; // ver PaginaDeFotos
}

type DatosDePersona = Pick<PersonaPublica, 'nombre' | 'alias'>;

/** Sin comillas de ningún tipo: Pinterest las busca como parte del nombre. */
const nombreSinComillas = (persona: DatosDePersona) =>
  nombreParaBuscar(persona).replace(/["“”„«»]/g, ' ').replace(/\s+/g, ' ').trim();

const DE_LOOKS = 'outfits';
const DE_MAS_LOOKS = 'street style';

const ARTICULOS = /\b(?:the|el|la|los|las)\b/g;
/** El nombre que se buscó, todo pegado: "A$AP Rocky outfits" y "asap rocky outfit" son el mismo. */
const nombreBuscado = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\$(?=\p{L})/gu, 's')
    .replace(/(\p{L})!(?=\p{L})/gu, '$1i')
    .toLowerCase()
    .replace(ARTICULOS, '')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .replace(/(?:outfits?|streetstyles?)$/, '');

/** Si Pinterest corrigió el nombre y buscó a otro: "omar courts outfits" en vez de "Omar Courtz outfits". */
export const buscoOtroNombre = (pedido: string, buscado: string): boolean => nombreBuscado(buscado) !== nombreBuscado(pedido);

export const looksEnPinterest = (persona: DatosDePersona, siguiente?: string): ConsultaDeFotos => ({
  en: 'pinterest',
  texto: `${nombreSinComillas(persona)} ${DE_LOOKS}`,
  ...(siguiente ? { siguiente } : {}),
});

/** El respaldo. Acá sí van comillas: sin ellas Google mezcla a otras personas. */
export const looksEnGoogle = (persona: DatosDePersona): ConsultaDeFotos => ({
  en: 'google',
  texto: `"${nombreSinComillas(persona)}" outfit full body street style`,
});

/** Para "Buscar más fotos": una sola página. */
export const masLooksEnPinterest = (persona: DatosDePersona): ConsultaDeFotos => ({
  en: 'pinterest',
  texto: `${nombreSinComillas(persona)} ${DE_MAS_LOOKS}`,
});
