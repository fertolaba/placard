/** Si el mazo de Outfits muestra accesorios. */
export interface AccesoriosEnOutfitsRepository {
  get(): Promise<boolean | null>; // null = nunca se eligió
  set(mostrar: boolean): Promise<void>;
}
