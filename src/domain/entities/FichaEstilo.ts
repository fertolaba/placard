import type { Formalidad } from './Formality';
import type { ClaveDeEstilo, EstiloReferente, PrendaClave, ToleranciaGrafica } from './Referente';

/** Cuánto conoce la IA el estilo de la persona. Con 'baja' no hay ficha. */
export const CONFIANZAS = ['alta', 'media', 'baja'] as const;
export type Confianza = (typeof CONFIANZAS)[number];

/** Cuántas claves lleva una ficha, ni más ni menos. */
export const CLAVES_POR_FICHA = 3;

/** Cómo se viste un referente según la IA, ya revisado: cada valor es uno de las listas del dominio. */
export interface FichaEstilo {
  confianza: Exclude<Confianza, 'baja'>;
  estilo: EstiloReferente;
  etiquetas: string[]; // nombres de estilos del catálogo, el principal primero
  resumen: string;
  claves: ClaveDeEstilo[]; // CLAVES_POR_FICHA
  paleta: string[]; // hex de GARMENT_COLORS
  prendasClave: PrendaClave[];
  cortes: string[]; // los cortes de prendasClave, sin repetir
  formality?: Formalidad;
  formalityRange?: readonly [Formalidad, Formalidad];
  graphics?: ToleranciaGrafica;
}

/** 'sin-informacion' = la IA no conoce bien su estilo; 'invalida' = la respuesta no alcanza para armar una ficha. */
export type ResultadoFicha = { tipo: 'ficha'; ficha: FichaEstilo } | { tipo: 'sin-informacion' } | { tipo: 'invalida' };
