import type { SavedOutfit } from '../entities/SavedOutfit';
import type { CurrentUserId } from '../repositories/AuthRepository';
import type { GarmentRepository } from '../repositories/GarmentRepository';
import type { SavedOutfitRepository } from '../repositories/SavedOutfitRepository';
import { tienePrendaViva } from '../services/guardadosVivos';
import { outfitKey } from '../services/outfitPreferences';

/** Con estas prendas o más, la lectura puede venir cortada: Supabase trae hasta 1000 filas y no avisa que faltan. */
export const PLACARD_CORTADO = 1000;

/** Lo máximo que el borrado de una prenda espera a leer el placard: sin conexión, hay que decir enseguida que no se pudo borrar. */
export const ESPERA_AL_BORRAR_MS = 3000;

/** Los que se quedaron sin ninguna prenda, y de qué cuenta son. */
export interface GuardadosSinPrendas {
  cuenta: string;
  outfits: readonly SavedOutfit[];
}

/**
 * Borra del teléfono los guardados que se quedaron sin ninguna prenda. No se puede deshacer: ante cualquier duda, no borra. Va en dos
 * pasos porque mirar el placard puede tardar y quitar tiene que esperar su turno con las demás escrituras.
 */
export class LimpiarGuardados {
  constructor(
    private readonly guardados: Pick<SavedOutfitRepository, 'getAll' | 'quitar'>,
    private readonly prendas: Pick<GarmentRepository, 'getAll'>,
    private readonly currentUserId: CurrentUserId,
    /** Si el placard es el de la cuenta, el de Supabase. Con las prendas de prueba se borrarían sus guardados de verdad. */
    private readonly esElDeLaCuenta: boolean,
  ) {}

  /** Los que hoy no tienen ninguna prenda. null = no hay, o no se puede saber. Lanza un error si no se pudo leer. */
  async sinPrendas(): Promise<GuardadosSinPrendas | null> {
    if (!this.esElDeLaCuenta) return null;
    const cuenta = await this.currentUserId();
    // Antes que el placard: uno que se guarde durante la lectura puede tener una prenda recién cargada, que esa lectura no trae.
    const guardados = await this.guardados.getAll();
    const placard = await this.leerPlacard();
    // Con la sesión vencida, Supabase contesta una lista vacía y ningún error.
    if (!placard || placard.size === 0 || (await this.currentUserId()) !== cuenta) return null;
    return juntar(cuenta, guardados.filter((outfit) => !tienePrendaViva(outfit, placard)));
  }

  /** Los que se van a quedar sin ninguna cuando se borre esa prenda. Se pide ANTES de borrarla. Lanza un error si no se pudieron leer. */
  async alBorrar(prendaId: string): Promise<GuardadosSinPrendas | null> {
    const cuenta = await this.currentUserId();
    const conElla = (await this.guardados.getAll()).filter(({ garmentIds }) => garmentIds.includes(prendaId));
    const esLaUnica = ({ garmentIds }: SavedOutfit) => garmentIds.every((id) => id === prendaId);
    const resto = conElla.every(esLaUnica) ? null : await this.elPlacardSin(prendaId);
    return juntar(cuenta, conElla.filter((outfit) => esLaUnica(outfit) || (resto !== null && !tienePrendaViva(outfit, resto))));
  }

  /** Solo los que siguen guardados con las mismas prendas. Devuelve false, sin escribir, si no quedaba ninguno. */
  quitar({ cuenta, outfits }: GuardadosSinPrendas): Promise<boolean> {
    const sobran = new Map(outfits.map(({ id, garmentIds }) => [id, outfitKey(garmentIds)]));
    return this.guardados.quitar(cuenta, ({ id, garmentIds }) => sobran.get(id) === outfitKey(garmentIds));
  }

  /** null = no se sabe. Que esté la prenda que se va a borrar es lo que prueba que la lectura es buena. */
  private async elPlacardSin(prendaId: string): Promise<ReadonlySet<string> | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const seAcaboElTiempo = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), ESPERA_AL_BORRAR_MS);
    });
    try {
      const placard = await Promise.race([this.leerPlacard(), seAcaboElTiempo]);
      return placard?.delete(prendaId) ? placard : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /** null = puede faltar alguna. Lanza un error si no se pudo leer. */
  private async leerPlacard(): Promise<Set<string> | null> {
    const prendas = await this.prendas.getAll();
    return prendas.length < PLACARD_CORTADO ? new Set(prendas.map(({ id }) => id)) : null;
  }
}

const juntar = (cuenta: string, outfits: readonly SavedOutfit[]): GuardadosSinPrendas | null => (outfits.length > 0 ? { cuenta, outfits } : null);
