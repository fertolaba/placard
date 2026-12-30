import { LOOKS_A_LA_VISTA, type LookReferente, type Referente } from './Referente';

/** Cuántas fotos se eligen para armar una versión personal. Todas entran a la vista en "Looks": no hay reserva. */
export const MIN_FOTOS_VERSION = 3;
export const MAX_FOTOS_VERSION = LOOKS_A_LA_VISTA;
/** Cuántas puede armar cada cuenta por día, contando las que reemplazan a otra. */
export const LIMITE_VERSIONES_POR_DIA = 10;

/** Una de las fotos que encontró el buscador para un referente, antes de que nadie la elija. */
export interface FotoCandidata extends LookReferente {
  id: string; // es lo único que la app manda de ella: la función no acepta direcciones
}

export interface CandidatasDeReferente {
  fotos: FotoCandidata[]; // primero las que eligió la IA
  /** Si queda sumar las de otra búsqueda: es una sola vez por referente, entre todas las cuentas. */
  puedeBuscarMas: boolean;
}

/** Lo que cambia en una versión personal. Quién es, su foto y su color son siempre los del catálogo. */
export type EstiloDeReferente = Pick<
  Referente,
  'estilo' | 'etiquetas' | 'resumen' | 'claves' | 'paleta' | 'prendasClave' | 'formality' | 'formalityRange' | 'graphics'
>;

/** La ficha que armó una cuenta con las fotos que eligió. No la ve nadie más y no cambia el catálogo. */
export interface VersionReferente {
  referenteId: string; // su id de Wikidata
  looks: LookReferente[]; // en el orden en que se eligieron
  estilo: EstiloDeReferente;
}
