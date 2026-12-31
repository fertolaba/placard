import type { Formalidad } from '../entities/Formality';
import type { CalzadoTipo, DetalleDePrenda, Estampado, Garment, GarmentCategory, Material, Subtipo } from '../entities/Garment';
import type { Season } from '../entities/Season';
import type { GarmentRepository } from '../repositories/GarmentRepository';
import { normalizeGarmentData } from '../services/garmentRules';
import type { GarmentColor } from '../services/garmentColors';
import type { PhotoStorage } from '../services/PhotoStorage';

export interface GarmentEdit {
  id: string;
  name: string;
  category: GarmentCategory;
  colorHex: string;
  colorName: string;
  secondaryColors: GarmentColor[];
  seasons: Season[];
  sporty: boolean;
  classic: boolean;
  calzadoTipo?: CalzadoTipo; // solo calzado
  estampado?: Estampado; // sin valor = no se sabe
  formalidad?: Formalidad; // sin valor = se deduce
  subtipo?: Subtipo; // de su categoría; sin valor = no se sabe
  material?: Material; // sin valor = no se sabe
  detalleAlAbrir: DetalleDePrenda; // el subtipo y el material que tenía la ficha al abrirse
  corte?: string; // sin corte = se borra el que tenía
  newPhotoUri: string | null; // null = dejar la foto que ya tiene
}

export class UpdateGarment {
  constructor(
    private readonly repository: GarmentRepository,
    private readonly photos: PhotoStorage,
  ) {}

  async execute(edit: GarmentEdit): Promise<Garment> {
    const current = await this.repository.getById(edit.id);
    if (!current) throw new Error('La prenda ya no existe.');

    const { id, newPhotoUri, detalleAlAbrir, ...fields } = edit;
    // "Completar datos de mis prendas" puede haberlos cargado con la ficha abierta: los que la persona no cambió quedan como están en la base.
    const subtipo = fields.subtipo === detalleAlAbrir.subtipo ? current.subtipo : fields.subtipo;
    const material = fields.material === detalleAlAbrir.material ? current.material : fields.material;
    const data = normalizeGarmentData({ ...fields, subtipo, material, photoRef: current.photoRef });
    if (newPhotoUri === null) return this.repository.update(id, data);

    const newRef = await this.photos.save(newPhotoUri);
    try {
      const updated = await this.repository.update(id, { ...data, photoRef: newRef });
      if (current.photoRef !== null && current.photoRef !== newRef) {
        await this.photos.remove(current.photoRef).catch(() => undefined); // la foto vieja ya no se usa
      }
      return updated;
    } catch (error) {
      await this.photos.remove(newRef).catch(() => undefined); // no dejar la foto nueva huérfana
      throw error;
    }
  }
}