/**
 * Las fotos de la cuenta con sesión que la IA ya miró sin distinguir la tela o el subtipo de la prenda. Se recuerdan para no gastar
 * de nuevo en la misma foto.
 */
export interface FotosSinDetalleRepository {
  /** De cada prenda, la referencia de la foto que se miró: si la prenda tiene otra, vuelve a estar pendiente. */
  getAll(): Promise<ReadonlyMap<string, string>>;
  agregar(garmentId: string, photoRef: string): Promise<void>;
}
