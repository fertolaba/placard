import type { GeneroReferente, Referente } from '../entities/Referente';
import type { Sex } from '../entities/Sex';

/** El género de referente que no se le muestra a cada perfil. */
const OCULTO_PARA: Record<Sex, GeneroReferente> = { masculino: 'female', femenino: 'male' };

/**
 * Si un referente se le muestra a un perfil: un perfil masculino no ve referentes 'female' y uno femenino no ve 'male'.
 * Los 'unisex' y los que no tienen género se muestran siempre; un perfil sin sexo definido ve todos.
 */
export function seMuestraAlPerfil(referente: Pick<Referente, 'gender'>, sex: Sex | null): boolean {
  return sex === null || referente.gender !== OCULTO_PARA[sex];
}

/** El único filtro de referentes por perfil: todos los cargados a mano pasan por acá (ver referentesDeInspiracion). */
export function referentesParaPerfil<T extends Pick<Referente, 'gender'>>(referentes: readonly T[], sex: Sex | null): T[] {
  return referentes.filter((referente) => seMuestraAlPerfil(referente, sex));
}

/**
 * La lista completa de Inspiración. Los que sumó la persona desde el buscador se muestran siempre, aunque su género no
 * coincida con el del perfil (los eligió ella), y van primero. Los cargados a mano pasan por el filtro de siempre y
 * conservan su orden.
 */
export function referentesDeInspiracion<T extends Pick<Referente, 'id' | 'gender'>>(
  cargadosAMano: readonly T[],
  agregados: readonly T[],
  sex: Sex | null,
): T[] {
  return [...agregados, ...referentesParaPerfil(cargadosAMano, sex)];
}
