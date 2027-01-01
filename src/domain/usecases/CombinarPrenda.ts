import { opcionesPara, type OpcionesParaPrenda } from '../services/combinarPrenda';
import type { SuggestOutfits } from './SuggestOutfits';

/** "¿Con qué la combino?": lo que mejor le va a una prenda, con el mismo motor y lo mismo aprendido que el mazo. */
export class CombinarPrenda {
  constructor(private readonly motor: Pick<SuggestOutfits, 'leer'>) {}

  /** null = la prenda ya no está en el placard. */
  async execute(id: string): Promise<OpcionesParaPrenda | null> {
    const { garments, preferences } = await this.motor.leer();
    const prenda = garments.find((garment) => garment.id === id);
    return prenda ? opcionesPara(prenda, garments, preferences) : null;
  }
}
