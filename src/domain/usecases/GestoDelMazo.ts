import type { GestoDelMazoRepository } from '../repositories/GestoDelMazoRepository';

/** El movimiento que enseña a deslizar la carta se hace una sola vez. */
export class GestoDelMazo {
  constructor(private readonly repository: GestoDelMazoRepository) {}

  /** Si no se puede leer, no: repetirlo molesta más que no mostrarlo. */
  async falta(): Promise<boolean> {
    return !(await this.repository.yaSeVio().catch(() => true));
  }

  async anotar(): Promise<void> {
    await this.repository.anotar().catch(() => undefined);
  }
}
