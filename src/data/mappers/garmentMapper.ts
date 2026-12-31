import { isFormalidad } from '../../domain/entities/Formality';
import { isCalzadoTipo, isEstampado, isMaterial, isSubtipoDe, type Garment, type GarmentCategory } from '../../domain/entities/Garment';
import { SEASONS } from '../../domain/entities/Season';
import { parseSecondaryColors } from './secondaryColors';

/** Forma de la prenda tal como viaja por la API (la fecha llega como texto). */
export interface GarmentDto {
  id: string;
  name: string;
  category: GarmentCategory;
  colorHex: string;
  colorName: string;
  secondaryColors?: unknown; // el servidor de ejemplo todavía no lo manda
  corte?: string; // el servidor de ejemplo todavía no lo manda; si llega, se usa
  calzadoTipo?: unknown; // lo mismo: si llega un tipo válido, se usa
  estampado?: unknown; // lo mismo: si llega un estampado válido, se usa
  formalidad?: unknown; // lo mismo: si llega una formalidad válida, se usa
  subtipo?: unknown; // lo mismo: si llega uno de su categoría, se usa
  material?: unknown; // lo mismo: si llega uno de la lista, se usa
  imageUri: string | null;
  createdAt: string;
}

/** El servidor de ejemplo todavía no maneja épocas, ropa deportiva ni clásica: se asume que sirve para las tres y que no es ninguna de las dos. */
export function toGarment(dto: GarmentDto): Garment {
  return {
    ...dto,
    secondaryColors: parseSecondaryColors(dto.secondaryColors),
    calzadoTipo: dto.category === 'calzado' && isCalzadoTipo(dto.calzadoTipo) ? dto.calzadoTipo : undefined,
    estampado: isEstampado(dto.estampado) ? dto.estampado : undefined,
    formalidad: isFormalidad(dto.formalidad) ? dto.formalidad : undefined,
    subtipo: isSubtipoDe(dto.category, dto.subtipo) ? dto.subtipo : undefined,
    material: isMaterial(dto.material) ? dto.material : undefined,
    photoRef: null,
    seasons: [...SEASONS],
    sporty: false,
    classic: false,
    createdAt: new Date(dto.createdAt),
  };
}