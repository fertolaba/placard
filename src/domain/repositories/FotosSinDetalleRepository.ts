/**
 * Las fotos de la cuenta con sesión que la IA ya miró sin distinguir algún dato de la prenda. Se recuerdan para no gastar de nuevo en
 * la misma foto. Hay una lista para la tela y el subtipo, y otra para la zona de los colores.
 */
export interface FotosSinDetalleRepository {
  /** De cada prenda, qué se miró (la referencia de la foto; con los colores, también cuáles): si cambió, vuelve a estar pendiente. */
  getAll(): Promise<ReadonlyMap<string, string>>;
  agregar(garmentId: string, mirado: string): Promise<void>;
}
