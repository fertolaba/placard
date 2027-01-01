/** Lo que se sabe de cada calzado de la cuenta con sesión, por id de prenda. Vive en el teléfono. */
export interface CalzadoAcomodadoRepository {
  /** De cada prenda: la referencia de la foto que ya está acomodada, o NO_DAR_VUELTA. */
  getAll(): Promise<ReadonlyMap<string, string>>;
  agregar(garmentId: string, valor: string): Promise<void>;
}
