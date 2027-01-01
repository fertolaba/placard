import type { SavedOutfit } from '../entities/SavedOutfit';

export interface SavedOutfitRepository {
  getAll(): Promise<SavedOutfit[]>;
  setAll(outfits: SavedOutfit[]): Promise<void>;
  /**
   * Saca de la lista de ESA cuenta los que sobran, aunque mientras tanto haya entrado otra. Devuelve false, sin escribir, si no había
   * ninguno.
   */
  quitar(cuenta: string, sobra: (outfit: SavedOutfit) => boolean): Promise<boolean>;
}
