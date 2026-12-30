import type { Artista, Referente } from '../entities/Referente';

export interface ReferenteRepository {
  getAll(): Promise<Referente[]>;
  /** La lista de artistas que el buscador muestra al instante, en su orden. */
  getArtistas(): Promise<readonly Artista[]>;
  getGuardados(): Promise<string[]>;
  setGuardados(ids: string[]): Promise<void>;
}
