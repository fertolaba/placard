/** Si en este teléfono ya se enseñó cómo se desliza la carta del mazo de Outfits. */
export interface GestoDelMazoRepository {
  yaSeVio(): Promise<boolean>;
  anotar(): Promise<void>;
}
