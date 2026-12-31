import type { DetalleDePrenda, Garment, GarmentCategory, NewGarment } from '../entities/Garment';

/**
 * Contrato: el dominio dice QUÉ necesita, no CÓMO se guarda.
 * Hoy hay una versión en memoria, una con SQLite y una por API.
 */
export interface GarmentRepository {
  getAll(): Promise<Garment[]>;
  getById(id: string): Promise<Garment | null>;
  add(input: NewGarment): Promise<Garment>;
  update(id: string, data: NewGarment): Promise<Garment>;
  remove(id: string): Promise<void>;
  /** Si se pueden guardar el subtipo y el material. false = a la base le faltan esas columnas: la app sigue como antes de tenerlas. */
  guardaDetalle(): Promise<boolean>;
  /**
   * Completa el subtipo y el material SOLO si siguen vacíos, en un paso de la base: lo que se haya cargado mientras tanto gana. El
   * subtipo es de `category`: si la prenda cambió de categoría, no se guarda. No toca ninguna otra columna.
   */
  completarDetalle(id: string, category: GarmentCategory, detalle: DetalleDePrenda): Promise<void>;
}