import type { SQLiteDatabase } from 'expo-sqlite';
import { isFormalidad } from '../../domain/entities/Formality';
import {
  isCalzadoTipo,
  isEstampado,
  isMaterial,
  isSubtipoDe,
  type DetalleDePrenda,
  type Garment,
  type GarmentCategory,
  type NewGarment,
  type ZonaDeColor,
} from '../../domain/entities/Garment';
import { SEASONS, normalizeSeasons, type Season } from '../../domain/entities/Season';
import type { CurrentUserId } from '../../domain/repositories/AuthRepository';
import type { GarmentChanges, GarmentRepository } from '../../domain/repositories/GarmentRepository';
import { parseSecondaryColors, sumarZonas } from '../mappers/secondaryColors';

/** Forma de la fila tal como está en la tabla (con nombres en snake_case). */
interface GarmentRow {
  id: string;
  name: string;
  category: GarmentCategory;
  color_hex: string;
  color_name: string;
  secondary_colors: string; // JSON: [{"name":"Blanco","hex":"#EDEAE4"}]
  seasons: string; // "verano,invierno"
  sporty: number; // 0 o 1
  classic: number; // 0 o 1
  corte: string | null; // null = sin corte
  calzado_tipo: string | null; // null = no es calzado o es una prenda vieja
  estampado: string | null; // null = prenda vieja o no se sabe
  formalidad: string | null; // null = prenda vieja o no se sabe
  subtipo: string | null; // null = no se sabe
  material: string | null; // null = no se sabe
  photo_ref: string | null;
  created_at: string;
}

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function parseSeasons(text: string): Season[] {
  const seasons = normalizeSeasons(text.split(','));
  return seasons.length > 0 ? seasons : [...SEASONS]; // si el dato está dañado, no se esconde la prenda
}

/** Cada consulta filtra por user_id: una cuenta nunca ve ni toca las prendas de otra que usó el mismo teléfono. */
export class SqliteGarmentRepository implements GarmentRepository {
  constructor(
    private readonly getDatabase: () => Promise<SQLiteDatabase>,
    private readonly resolvePhoto: (ref: string) => string,
    private readonly currentUserId: CurrentUserId,
  ) {}

  private toGarment(row: GarmentRow): Garment {
    return {
      id: row.id,
      name: row.name,
      category: row.category,
      colorHex: row.color_hex,
      colorName: row.color_name,
      secondaryColors: parseSecondaryColors(row.secondary_colors),
      seasons: parseSeasons(row.seasons),
      sporty: row.sporty === 1,
      classic: row.classic === 1,
      corte: row.corte ?? undefined,
      calzadoTipo: isCalzadoTipo(row.calzado_tipo) ? row.calzado_tipo : undefined,
      estampado: isEstampado(row.estampado) ? row.estampado : undefined,
      formalidad: isFormalidad(row.formalidad) ? row.formalidad : undefined,
      subtipo: isSubtipoDe(row.category, row.subtipo) ? row.subtipo : undefined,
      material: isMaterial(row.material) ? row.material : undefined,
      photoRef: row.photo_ref,
      imageUri: row.photo_ref === null ? null : this.resolvePhoto(row.photo_ref),
      createdAt: new Date(row.created_at),
    };
  }

  async getAll(): Promise<Garment[]> {
    const [db, userId] = await Promise.all([this.getDatabase(), this.currentUserId()]);
    // Las más nuevas primero; las que se crearon juntas, en el orden en que entraron.
    const rows = await db.getAllAsync<GarmentRow>(
      'SELECT * FROM garments WHERE user_id = ? ORDER BY created_at DESC, rowid ASC',
      userId,
    );
    return rows.map((row) => this.toGarment(row));
  }

  async getById(id: string): Promise<Garment | null> {
    const [db, userId] = await Promise.all([this.getDatabase(), this.currentUserId()]);
    const row = await db.getFirstAsync<GarmentRow>('SELECT * FROM garments WHERE id = ? AND user_id = ?', id, userId);
    return row ? this.toGarment(row) : null;
  }

  async add(input: NewGarment): Promise<Garment> {
    const [db, userId] = await Promise.all([this.getDatabase(), this.currentUserId()]);
    const id = newId();
    const createdAt = new Date();
    await db.runAsync(
      'INSERT INTO garments (id, user_id, name, category, color_hex, color_name, secondary_colors, seasons, sporty, classic, corte, calzado_tipo, estampado, formalidad, subtipo, material, photo_ref, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id,
      userId,
      input.name,
      input.category,
      input.colorHex,
      input.colorName,
      JSON.stringify(input.secondaryColors),
      input.seasons.join(','),
      input.sporty ? 1 : 0,
      input.classic ? 1 : 0,
      input.corte ?? null,
      input.calzadoTipo ?? null,
      input.estampado ?? null,
      input.formalidad ?? null,
      input.subtipo ?? null,
      input.material ?? null,
      input.photoRef,
      createdAt.toISOString(),
    );
    return {
      ...input,
      id,
      createdAt,
      imageUri: input.photoRef === null ? null : this.resolvePhoto(input.photoRef),
    };
  }

  async update(id: string, data: GarmentChanges): Promise<Garment> {
    const foto = data.photoRef === undefined ? [] : [data.photoRef];
    const [db, userId] = await Promise.all([this.getDatabase(), this.currentUserId()]);
    const result = await db.runAsync(
      `UPDATE garments SET name = COALESCE(?, name), category = ?, color_hex = ?, color_name = ?, secondary_colors = ?, seasons = ?, sporty = ?, classic = ?, corte = ?, calzado_tipo = ?, estampado = ?, formalidad = ?, subtipo = ?, material = ?${foto.length > 0 ? ', photo_ref = ?' : ''} WHERE id = ? AND user_id = ?`,
      data.name ?? null,
      data.category,
      data.colorHex,
      data.colorName,
      JSON.stringify(data.secondaryColors),
      data.seasons.join(','),
      data.sporty ? 1 : 0,
      data.classic ? 1 : 0,
      data.corte ?? null, // sin corte = se borra el que tenía
      data.calzadoTipo ?? null,
      data.estampado ?? null,
      data.formalidad ?? null,
      data.subtipo ?? null,
      data.material ?? null,
      ...foto,
      id,
      userId,
    );
    if (result.changes === 0) throw new Error('La prenda ya no existe.');
    const updated = await this.getById(id);
    if (!updated) throw new Error('La prenda ya no existe.');
    return updated;
  }

  async remove(id: string): Promise<void> {
    const [db, userId] = await Promise.all([this.getDatabase(), this.currentUserId()]);
    await db.runAsync('DELETE FROM garments WHERE id = ? AND user_id = ?', id, userId);
  }

  async guardaDetalle(): Promise<boolean> {
    return true; // la migración local corre sola al abrir la base
  }

  async completarDetalle(id: string, category: GarmentCategory, { subtipo, material }: DetalleDePrenda): Promise<void> {
    const [db, userId] = await Promise.all([this.getDatabase(), this.currentUserId()]);
    // Cada dato por separado: que uno ya esté cargado no impide completar el otro.
    if (isSubtipoDe(category, subtipo)) {
      await db.runAsync('UPDATE garments SET subtipo = ? WHERE id = ? AND user_id = ? AND category = ? AND subtipo IS NULL', subtipo, id, userId, category);
    }
    if (isMaterial(material)) {
      await db.runAsync('UPDATE garments SET material = ? WHERE id = ? AND user_id = ? AND category = ? AND material IS NULL', material, id, userId, category);
    }
  }

  async completarZonas(id: string, zonas: ReadonlyMap<string, ZonaDeColor>): Promise<void> {
    const [db, userId] = await Promise.all([this.getDatabase(), this.currentUserId()]);
    const row = await db.getFirstAsync<{ secondary_colors: string }>('SELECT secondary_colors FROM garments WHERE id = ? AND user_id = ?', id, userId);
    const colores = row && sumarZonas(row.secondary_colors, zonas);
    if (!colores) return;
    // La condición sobre lo que se leyó: si la persona cambió los colores mientras tanto, gana lo suyo.
    await db.runAsync(
      'UPDATE garments SET secondary_colors = ? WHERE id = ? AND user_id = ? AND secondary_colors = ?',
      JSON.stringify(colores),
      id,
      userId,
      row.secondary_colors,
    );
  }

  async cambiarFoto(id: string, photoRef: string, anterior: string): Promise<Garment | null> {
    return this.cambiarSiSigue('photo_ref', id, photoRef, anterior);
  }

  async cambiarNombre(id: string, nombre: string, anterior: string): Promise<Garment | null> {
    return this.cambiarSiSigue('name', id, nombre, anterior);
  }

  private async cambiarSiSigue(columna: 'photo_ref' | 'name', id: string, valor: string, anterior: string): Promise<Garment | null> {
    const [db, userId] = await Promise.all([this.getDatabase(), this.currentUserId()]);
    const { changes } = await db.runAsync(
      `UPDATE garments SET ${columna} = ? WHERE id = ? AND user_id = ? AND ${columna} = ?`,
      valor,
      id,
      userId,
      anterior,
    );
    return changes === 0 ? null : this.getById(id);
  }
}
