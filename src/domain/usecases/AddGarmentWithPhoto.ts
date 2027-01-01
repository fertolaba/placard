import type { Formalidad } from '../entities/Formality';
import type { CalzadoTipo, ColorSecundario, Estampado, Garment, GarmentCategory, Material, Subtipo } from '../entities/Garment';
import type { Season } from '../entities/Season';
import type { GarmentRepository } from '../repositories/GarmentRepository';
import type { PhotoStorage } from '../services/PhotoStorage';
import type { AddGarment } from './AddGarment';

export interface GarmentDraft {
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
  corte?: string;
  photoUri: string | null; // foto recién sacada o elegida (todavía en una carpeta temporal)
  espejada?: boolean; // esa foto quedó al revés de como se sacó
}

export class AddGarmentWithPhoto {
  constructor(
    private readonly addGarment: AddGarment,
    private readonly photos: PhotoStorage,
    private readonly repository: Pick<GarmentRepository, 'getAll'>,
  ) {}

  /** Guarda la foto de forma permanente y después la prenda; si la prenda falla, borra la foto. */
  async execute(draft: GarmentDraft): Promise<Garment> {
    const { photoUri, espejada, ...data } = draft;
    const photoRef = photoUri === null ? null : await this.photos.save(photoUri, espejada);
    try {
      return await this.addGarment.execute({ ...data, photoRef });
    } catch (error) {
      if (photoRef === null) throw error;
      const cargada = await this.laQueTiene(photoRef);
      if (cargada) return cargada;
      if (cargada === null) await this.photos.remove(photoRef).catch(() => undefined);
      throw error;
    }
  }

  /**
   * La base puede contestar con un error y haber guardado igual (se cortó la red al responder): borrarle la foto la dejaría sin ella, y
   * cargarla de nuevo, repetida. null = no se cargó; undefined = no se pudo saber.
   */
  private laQueTiene(photoRef: string): Promise<Garment | null | undefined> {
    return this.repository.getAll().then(
      (prendas) => prendas.find((prenda) => prenda.photoRef === photoRef) ?? null,
      () => undefined,
    );
  }
}