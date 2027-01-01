import type { DetalleDePrenda, Garment, GarmentCategory, NewGarment, ZonaDeColor } from '../../domain/entities/Garment';
import type { GarmentChanges, GarmentRepository } from '../../domain/repositories/GarmentRepository';
import type { HttpClient } from '../http/HttpClient';
import { toGarment, type GarmentDto } from '../mappers/garmentMapper';

/** Habla con el servidor de /server (o con cualquier API que respete el mismo contrato). */
export class ApiGarmentRepository implements GarmentRepository {
  constructor(private readonly http: HttpClient) {}

  async getAll(): Promise<Garment[]> {
    const dtos = await this.http.get<GarmentDto[]>('/api/garments');
    return dtos.map(toGarment);
  }

  async getById(id: string): Promise<Garment | null> {
    return (await this.getAll()).find((garment) => garment.id === id) ?? null;
  }

  async add(input: NewGarment): Promise<Garment> {
    const dto = await this.http.post<GarmentDto>('/api/garments', input);
    return toGarment(dto);
  }

  async update(_id: string, _data: GarmentChanges): Promise<Garment> {
    throw new Error('El servidor de ejemplo todavía no permite editar prendas.');
  }

  async remove(_id: string): Promise<void> {
    throw new Error('El servidor de ejemplo todavía no permite borrar prendas.');
  }

  /** El servidor de ejemplo todavía no guarda el subtipo ni el material: no se ofrece completarlos. */
  async guardaDetalle(): Promise<boolean> {
    return false;
  }

  async completarDetalle(_id: string, _category: GarmentCategory, _detalle: DetalleDePrenda): Promise<void> {}

  async completarZonas(_id: string, _zonas: ReadonlyMap<string, ZonaDeColor>): Promise<void> {}

  async cambiarNombre(_id: string, _nombre: string, _anterior: string): Promise<Garment | null> {
    throw new Error('El servidor de ejemplo todavía no permite editar prendas.');
  }

  async cambiarFoto(_id: string, _photoRef: string, _anterior: string): Promise<Garment | null> {
    throw new Error('El servidor de ejemplo todavía no permite editar prendas.');
  }
}
