import type { Formalidad } from '../entities/Formality';
import type { CalzadoTipo, ColorSecundario, DetalleDePrenda, Estampado, Garment, GarmentCategory, Material, Subtipo } from '../entities/Garment';
import type { Season } from '../entities/Season';
import type { GarmentChanges, GarmentRepository } from '../repositories/GarmentRepository';
import { conZonas, normalizeGarmentData, zonasDe } from '../services/garmentRules';
import type { PhotoStorage } from '../services/PhotoStorage';
import { reemplazarFoto } from './reemplazarFoto';

export interface GarmentEdit {
  id: string;
  name: string;
  category: GarmentCategory;
  colorHex: string;
  colorName: string;
  secondaryColors: ColorSecundario[];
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
  nombreAlAbrir?: string; // el que tenía la ficha al abrirse; sin valor, se guarda `name` siempre
  newPhotoUri: string | null; // null = dejar la foto que ya tiene
  espejada?: boolean; // la foto nueva quedó al revés de como se sacó
}

export class UpdateGarment {
  constructor(
    private readonly repository: GarmentRepository,
    private readonly photos: PhotoStorage,
  ) {}

  async execute({ newPhotoUri, espejada, ...edit }: GarmentEdit): Promise<Garment> {
    const { id } = edit;
    if (newPhotoUri !== null) {
      const ponerla = (photoRef: string, current: Garment) => this.repository.update(id, { ...this.datos(edit, current), photoRef });
      return reemplazarFoto(id, { uri: newPhotoUri, espejada: espejada === true }, ponerla, this.repository, this.photos);
    }
    const current = await this.repository.getById(id);
    if (!current) throw new Error('La prenda ya no existe.');
    return this.repository.update(id, this.datos(edit, current)); // sin la foto: "Acomodar mi calzado" la puede estar cambiando
  }

  private datos({ id: _id, detalleAlAbrir, nombreAlAbrir, ...fields }: Omit<GarmentEdit, 'newPhotoUri' | 'espejada'>, current: Garment): Omit<GarmentChanges, 'photoRef'> {
    // "Completar datos de mis prendas" puede haberlos cargado con la ficha abierta: los que la persona no cambió quedan como están en la base.
    const subtipo = fields.subtipo === detalleAlAbrir.subtipo ? current.subtipo : fields.subtipo;
    const material = fields.material === detalleAlAbrir.material ? current.material : fields.material;
    const secondaryColors = conZonas(fields.secondaryColors, zonasDe(current.secondaryColors)); // la zona no se edita: un color que sigue estando conserva la suya
    const { name, ...datos } = normalizeGarmentData({ ...fields, subtipo, material, secondaryColors });
    return fields.name === nombreAlAbrir ? datos : { ...datos, name }; // el que no cambió no se escribe: lo puede estar poniendo ReconocerCalzado
  }
}