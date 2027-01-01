import type { GarmentRepository } from '../repositories/GarmentRepository';
import type { PhotoStorage } from '../services/PhotoStorage';

export class DeleteGarment {
  constructor(
    private readonly repository: GarmentRepository,
    private readonly photos: PhotoStorage,
  ) {}

  /** Borra la prenda y su foto. Devuelve false, sin hacer nada, si no la encontró: ya no existe o se venció la sesión. */
  async execute(id: string): Promise<boolean> {
    const current = await this.repository.getById(id);
    if (!current) return false;
    await this.repository.remove(id);
    if (current.photoRef !== null) await this.photos.remove(current.photoRef).catch(() => undefined);
    return true;
  }
}