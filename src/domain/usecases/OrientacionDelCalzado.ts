import type { Garment } from '../entities/Garment';
import type { CalzadoAcomodadoRepository } from '../repositories/CalzadoAcomodadoRepository';

/** La persona dijo que no: esa prenda no se espeja sola nunca más, tampoco con otra foto. */
export const NO_DAR_VUELTA = 'no-dar-vuelta';

type FotoDeCalzado = Pick<Garment, 'id' | 'photoRef'>;

const decidida = (anotados: ReadonlyMap<string, string>, { id, photoRef }: FotoDeCalzado): boolean => {
  const anotado = anotados.get(id);
  return anotado !== undefined && (anotado === NO_DAR_VUELTA || anotado === photoRef);
};

/** Qué calzado ya está acomodado, para no volver a tocarlo ni a preguntar. */
export class OrientacionDelCalzado {
  private enFila: Promise<void> = Promise.resolve(); // se anota de a uno: cada vez se guarda la lista entera, y se perdería el otro

  constructor(private readonly acomodados: CalzadoAcomodadoRepository) {}

  /**
   * Si la foto de esa prenda ya no se espeja sola: la persona dijo que no, o esa misma foto ya se acomodó. Nunca falla: si no se pudo
   * leer contesta que sí, porque puede haber un "no".
   */
  async estaDecidida(prenda: FotoDeCalzado): Promise<boolean> {
    return this.acomodados.getAll().then(
      (anotados) => decidida(anotados, prenda),
      () => true,
    );
  }

  /** Si la persona dijo que no a esa prenda: vale para cualquier foto. Nunca falla: si no se pudo leer, contesta que sí. */
  async dijoQueNo(id: string): Promise<boolean> {
    return this.estaDecidida({ id, photoRef: null });
  }

  /** Las que falta acomodar, con una sola lectura. Lanza un error si no se pudo leer. */
  async sinDecidir<T extends FotoDeCalzado>(prendas: readonly T[]): Promise<T[]> {
    const anotados = await this.acomodados.getAll();
    return prendas.filter((prenda) => !decidida(anotados, prenda));
  }

  /** La foto que tiene ahora ya está como va. No pisa un "no" de la persona. Nunca falla: a lo sumo se vuelve a mirar. */
  async anotarAcomodada({ id, photoRef }: FotoDeCalzado): Promise<void> {
    if (photoRef === null) return;
    await this.anotar(async () => {
      if ((await this.acomodados.getAll()).get(id) !== NO_DAR_VUELTA) await this.acomodados.agregar(id, photoRef);
    });
  }

  /** La persona tocó "Deshacer" o la desmarcó: no se vuelve a espejar nunca. Nunca falla. */
  async anotarQueNo(id: string): Promise<void> {
    await this.anotar(() => this.acomodados.agregar(id, NO_DAR_VUELTA));
  }

  private anotar(tarea: () => Promise<void>): Promise<void> {
    this.enFila = this.enFila.then(tarea).catch(() => undefined);
    return this.enFila;
  }
}
