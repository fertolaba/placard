import type { SavedOutfit } from '../entities/SavedOutfit';
import type { SavedOutfitRepository } from '../repositories/SavedOutfitRepository';
import { outfitKey } from '../services/outfitPreferences';
import { cambianLosAccesorios, esPropio, guardadoConEsaRopa, guardadoConEstasPrendas, nombreDeOutfit } from '../services/outfitsPropios';

export interface PedidoDeOutfitPropio {
  id?: string; // el que se está editando; sin id, es nuevo
  desde?: string; // el guardado con el que se abrió, sin editarlo: con otra ropa queda como estaba
  garmentIds: readonly string[]; // en orden: arriba, abajo y, si lleva, calzado
  nombre: string;
  accesorioIds?: readonly string[]; // uno por lugar; sin valor, el que se edita conserva los suyos
}

export interface OutfitPropioGuardado {
  estado: 'guardado' | 'ya-estaba'; // 'ya-estaba' = otro guardado tiene esas prendas: no se escribió nada
  outfit: SavedOutfit; // el que quedó, o el que ya estaba
  lista: SavedOutfit[];
}

export class GuardarOutfitPropio {
  constructor(
    private readonly repository: Pick<SavedOutfitRepository, 'getAll' | 'setAll'>,
    private readonly newId: () => string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /**
   * El nuevo va primero; el que se edita cambia en su lugar. Si lo borraron mientras tanto, se guarda como nuevo. Si otro guardado ya
   * tiene esa ropa, no se repite: como mucho se le cambian los accesorios, sin tocar nada más.
   */
  async execute({ id, desde, garmentIds, nombre, accesorioIds }: PedidoDeOutfitPropio): Promise<OutfitPropioGuardado> {
    const lista = await this.repository.getAll();
    const editado = lista.find((outfit) => outfit.id === id && esPropio(outfit)); // los que no armó la persona no se tocan
    const repetido = editado ? guardadoConEstasPrendas(lista, garmentIds, editado.id) : guardadoConEsaRopa(lista, garmentIds, desde);
    if (repetido) {
      const cambian =
        !editado && accesorioIds !== undefined && cambianLosAccesorios(repetido.accesorioIds ?? [], accesorioIds, repetido.id === desde);
      return cambian ? this.cambiarAccesorios(lista, repetido, accesorioIds) : { estado: 'ya-estaba', outfit: repetido, lista };
    }

    // Sin nombre: el que se edita conserva el suyo, y uno nuevo se nombra por sus prendas, como las variantes.
    const title = nombreDeOutfit(nombre) || editado?.title;
    const mismasPrendas = editado !== undefined && outfitKey(editado.garmentIds) === outfitKey(garmentIds);
    const accesorios = accesorioIds ?? editado?.accesorioIds ?? [];
    const outfit: SavedOutfit = {
      id: editado?.id ?? `propio-${this.newId()}`,
      garmentIds: [...garmentIds],
      styleId: null,
      ...(title ? { title } : {}),
      propioDesde: mismasPrendas ? editado.propioDesde : this.now().toISOString(),
      ...(accesorios.length > 0 ? { accesorioIds: [...accesorios] } : {}),
    };
    const nueva = editado ? lista.map((item) => (item === editado ? outfit : item)) : [outfit, ...lista];
    await this.repository.setAll(nueva);
    return { estado: 'guardado', outfit, lista: nueva };
  }

  private async cambiarAccesorios(lista: SavedOutfit[], guardado: SavedOutfit, accesorioIds: readonly string[]): Promise<OutfitPropioGuardado> {
    const outfit: SavedOutfit = { ...guardado, accesorioIds: [...accesorioIds] };
    if (accesorioIds.length === 0) delete outfit.accesorioIds;
    const nueva = lista.map((item) => (item === guardado ? outfit : item));
    await this.repository.setAll(nueva);
    return { estado: 'guardado', outfit, lista: nueva };
  }
}
