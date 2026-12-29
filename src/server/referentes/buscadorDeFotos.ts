/**
 * De dónde salen las fotos de los looks. El resto de la función usa solo esto: para cambiar de proveedor alcanza con otro
 * archivo como serpApi.ts.
 */

/** Una foto tal como la encontró el proveedor, sin filtrar. Los textos y las direcciones son de terceros. */
export interface FotoEncontrada {
  titulo: string;
  paginaUrl: string;
  sitio: string; // "Pinterest"; vacío si no lo dice
  url: string; // la imagen original
  miniatura: string;
  ancho: number; // de la original, en píxeles; 0 = no se sabe
  alto: number;
  esProducto: boolean; // está en venta
}

export interface ConsultaDeFotos {
  texto: string;
  soloVerticales: boolean;
}

/**
 * - 'sin_cupo': se acabaron las búsquedas del mes o de la hora.
 * - 'clave': el proveedor no aceptó la clave.
 * - 'red': no contestó, o tardó demasiado.
 * - 'proveedor': contestó algo que no sirve.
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
  /** Una búsqueda, en el orden del proveedor. Vacío = no encontró nada. Lanza BuscadorDeFotosError. */
  buscar(consulta: ConsultaDeFotos): Promise<FotoEncontrada[]>;
  /** Si una miniatura está en los servidores del proveedor. Solo se descargan esas. */
  esMiniaturaPropia(url: string): boolean;
}
