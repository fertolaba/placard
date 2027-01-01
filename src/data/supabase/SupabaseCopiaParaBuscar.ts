import type { SupabaseClient } from '@supabase/supabase-js';
import type { Garment } from '../../domain/entities/Garment';
import type { CurrentUserId } from '../../domain/repositories/AuthRepository';
import { rutaDeLaCopia, type CopiaParaBuscar } from '../../domain/services/CopiaParaBuscar';
import type { EditorDeFoto } from '../../domain/services/EditorDeFoto';
import { DADA_VUELTA } from '../../domain/services/orientacion';
import { borrarTemporal } from '../imaging/borrarTemporal';
import { readPhotoBytes } from './readPhotoBytes';
import { GARMENT_PHOTOS_BUCKET } from './SupabasePhotoStorage';
import { contentTypeOf } from './uploadPhoto';

/** Una copia que ya está subida o se está subiendo. */
interface CopiaEnUso {
  usos: number; // cuántas búsquedas la necesitan
  ruta: Promise<string>;
}

/**
 * La copia al derecho de una foto espejada, en la carpeta de la cuenta del bucket privado. La cuenta puede subir y borrar ahí, pero no
 * reemplazar: por eso primero se borra la que pudo quedar de antes.
 */
export class SupabaseCopiaParaBuscar implements CopiaParaBuscar {
  /** Si la misma prenda se pide dos veces a la vez, comparten la copia: la primera en terminar no se la saca a la otra. */
  private readonly enUso = new Map<string, CopiaEnUso>();

  constructor(
    private readonly client: SupabaseClient,
    private readonly currentUserId: CurrentUserId,
    private readonly editor: EditorDeFoto,
  ) {}

  async dejar(prenda: Pick<Garment, 'id' | 'imageUri'>): Promise<void> {
    const copia = this.enUso.get(prenda.id) ?? { usos: 0, ruta: this.subir(prenda) };
    copia.usos += 1;
    this.enUso.set(prenda.id, copia);
    await copia.ruta;
  }

  async quitar(garmentId: string): Promise<void> {
    const copia = this.enUso.get(garmentId);
    if (!copia) return;
    copia.usos -= 1;
    if (copia.usos > 0) return;
    this.enUso.delete(garmentId);
    const ruta = await copia.ruta.catch(() => null); // si no se pudo subir, ya no quedó nada
    if (ruta !== null) await this.borrar(ruta);
  }

  private async subir({ id, imageUri }: Pick<Garment, 'id' | 'imageUri'>): Promise<string> {
    if (imageUri === null) throw new Error('No se consiguió la dirección de la foto.');
    const ruta = rutaDeLaCopia(await this.currentUserId(), id);
    const temporal = await this.editor.orientar(imageUri, DADA_VUELTA);
    try {
      const bytes = await readPhotoBytes(temporal);
      await this.borrar(ruta);
      const { error } = await this.client.storage
        .from(GARMENT_PHOTOS_BUCKET)
        .upload(ruta, bytes, { contentType: contentTypeOf(temporal), upsert: false });
      if (!error) return ruta;
      await this.borrar(ruta).catch(() => undefined); // puede haber llegado aunque la respuesta no
      throw new Error('No se pudo subir la copia de la foto.');
    } finally {
      borrarTemporal(temporal);
    }
  }

  private async borrar(ruta: string): Promise<void> {
    const { error } = await this.client.storage.from(GARMENT_PHOTOS_BUCKET).remove([ruta]);
    if (error) throw new Error('No se pudo borrar la copia de la foto.');
  }
}
