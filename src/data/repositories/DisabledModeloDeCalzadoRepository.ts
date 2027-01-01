import { ModeloError, type ModeloDeCalzadoRepository } from '../../domain/repositories/ModeloDeCalzadoRepository';
import type { CopiaParaBuscar } from '../../domain/services/CopiaParaBuscar';

/** Sin las prendas en Supabase no hay de dónde buscar la foto: el calzado se queda con el nombre que le dio la IA. */
export class DisabledModeloDeCalzadoRepository implements ModeloDeCalzadoRepository, CopiaParaBuscar {
  async get(): Promise<never> {
    throw new ModeloError('no-disponible');
  }

  async buscar(): Promise<never> {
    throw new ModeloError('no-disponible');
  }

  async responder(): Promise<void> {}

  async dejar(): Promise<void> {}

  async quitar(): Promise<void> {}
}
