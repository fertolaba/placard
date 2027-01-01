import type { AccesoriosEnOutfitsRepository } from '../repositories/AccesoriosEnOutfitsRepository';

export class GetAccesoriosEnOutfits {
  constructor(private readonly repository: AccesoriosEnOutfitsRepository) {}

  async execute(): Promise<boolean> {
    return (await this.repository.get()) ?? true;
  }
}
