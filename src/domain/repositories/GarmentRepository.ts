import type { DetalleDePrenda, Garment, GarmentCategory, NewGarment, ZonaDeColor } from '../entities/Garment';

/** Los datos de una prenda que se edita. Sin `photoRef` o sin `name`, los que tiene no se tocan. */
export type GarmentChanges = Omit<NewGarment, 'photoRef' | 'name'> & Partial<Pick<NewGarment, 'photoRef' | 'name'>>;

/**
 * Contrato: el dominio dice QUÉ necesita, no CÓMO se guarda.
 * Hoy hay una versión en memoria, una con SQLite y una por API.
 */
export interface GarmentRepository {
  getAll(): Promise<Garment[]>;
  getById(id: string): Promise<Garment | null>;
  add(input: NewGarment): Promise<Garment>;
  update(id: string, data: GarmentChanges): Promise<Garment>;
  remove(id: string): Promise<void>;
  /** Si se pueden guardar el subtipo y el material. false = a la base le faltan esas columnas: la app sigue como antes de tenerlas. */
  guardaDetalle(): Promise<boolean>;
  /**
   * Completa el subtipo y el material SOLO si siguen vacíos, en un paso de la base: lo que se haya cargado mientras tanto gana. El
   * subtipo es de `category`: si la prenda cambió de categoría, no se guarda. No toca ninguna otra columna.
   */
  completarDetalle(id: string, category: GarmentCategory, detalle: DetalleDePrenda): Promise<void>;
  /**
   * Le suma la zona (por hex, en mayúsculas) a los colores secundarios que no la tienen, SOLO si la lista no cambió mientras tanto. No
   * agrega, saca ni cambia ningún color, y no toca ninguna otra columna.
   */
  completarZonas(id: string, zonas: ReadonlyMap<string, ZonaDeColor>): Promise<void>;
  /**
   * Cambia SOLO la foto, y solo si sigue siendo `anterior`: lo que se haya editado mientras tanto queda. Devuelve la prenda con la foto
   * nueva, o null si no se cambió porque ya no existe o ya tiene otra foto.
   */
  cambiarFoto(id: string, photoRef: string, anterior: string): Promise<Garment | null>;
  /** Lo mismo con el nombre: solo si sigue siendo `anterior`, en un paso de la base. Uno que haya escrito la persona gana. */
  cambiarNombre(id: string, nombre: string, anterior: string): Promise<Garment | null>;
}