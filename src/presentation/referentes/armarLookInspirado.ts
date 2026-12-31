import type { ImperativeRouter } from 'expo-router';
import { ESTILO_OUTFIT, type Referente } from '../../domain/entities/Referente';

/**
 * Abre Outfits con el estilo del referente. Con su id, Outfits arma las variantes solo con prendas que van con su formalidad y
 * su estampado. Si su estilo no tiene un equivalente, o todavía no se sabe, se abre como siempre.
 */
export function armarLookInspirado(router: Pick<ImperativeRouter, 'navigate'>, referente: Pick<Referente, 'id' | 'estilo'> | null): void {
  const estilo = referente ? ESTILO_OUTFIT[referente.estilo] : undefined;
  router.navigate({ pathname: '/outfits', params: referente && estilo ? { estilo, referente: referente.id } : {} });
}
