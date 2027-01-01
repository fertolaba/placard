import type { AccesoriosEnOutfitsRepository } from '../repositories/AccesoriosEnOutfitsRepository';

export class SetAccesoriosEnOutfits {
  constructor(private readonly repository: AccesoriosEnOutfitsRepository) {}

  execute(mostrar: boolean): Promise<void> {
    return this.repository.set(mostrar);
  }
}
