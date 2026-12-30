/**
 * De dónde salen las fotos de los looks. El resto de la función usa solo esto: para cambiar de proveedor alcanza con otro
 * archivo como serpApi.ts.
 */

/** Una foto tal como la encontró el proveedor, sin filtrar. Los textos y las direcciones son de terceros. */
export interface FotoEncontrada {
  titulo: string;
  // Lo demás que dice de ella un pin. Vacíos si no lo trae o si es de Google.
  descripcion: string;
  alternativo: string; // el texto para quien no ve la foto
  tablero: string; // el nombre del tablero donde alguien la guardó
  paginaUrl: string;
  sitio: string; // "Pinterest"; vacío si no lo dice
  url: string; // la imagen original
  miniatura: string;
  ancho: number; // de la original, en píxeles; 0 = no se sabe
  alto: number;
  esProducto: boolean; // está en venta, o tiene precio
  esVideo: boolean;
}

/** `siguiente` es lo que devolvió la página anterior de esa misma búsqueda; sin valor, la primera. */
export type ConsultaDeFotos = { en: 'pinterest'; texto: string; siguiente?: string } | { en: 'google'; texto: string };

export interface PaginaDeFotos {
  fotos: FotoEncontrada[]; // en el orden del proveedor. Vacío = no encontró nada
  siguiente: string | null; // para pedir la que sigue; null = no hay más
  /** El proveedor corrigió la consulta y buscó otra cosa: lo que no nombre a la persona puede ser de cualquiera. */
  corregida: boolean;
}

/**
 * - 'sin_cupo': se acabaron las búsquedas del mes o de la hora.
 * - 'clave': el proveedor no aceptó la clave.
 * - 'red': no contestó, tardó demasiado o tuvo un problema suyo: más tarde puede andar.
 * - 'proveedor': contestó algo que no sirve, o no aceptó lo que se le pidió.
 */
export type MotivoBuscador = 'sin_cupo' | 'clave' | 'red' | 'proveedor';

/** El mensaje lo escribe la función: nunca lleva la dirección del pedido ni el texto original del error, que tienen la clave. */
export class BuscadorDeFotosError extends Error {
  readonly code: MotivoBuscador;

  constructor(motivo: MotivoBuscador, message: string) {
    super(message);
    this.name = 'BuscadorDeFotosError';
    this.code = motivo;
  }
}

export interface BuscadorDeFotos {
  /** Una página: cada una gasta una búsqueda del cupo. Lanza BuscadorDeFotosError. */
  buscar(consulta: ConsultaDeFotos): Promise<PaginaDeFotos>;
}
