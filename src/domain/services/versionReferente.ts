import type { Referente } from '../entities/Referente';
import { MAX_FOTOS_VERSION, MIN_FOTOS_VERSION, type VersionReferente } from '../entities/VersionReferente';

/** Si con esas fotos se puede armar una versión: entre 3 y 6, sin repetir. Lo usan la app y la función. */
export function esSeleccionValida(fotos: readonly string[]): boolean {
  return fotos.length >= MIN_FOTOS_VERSION && fotos.length <= MAX_FOTOS_VERSION && new Set(fotos).size === fotos.length;
}

/**
 * El referente como lo ve esa cuenta: con el estilo de su versión, si tiene. Lo que la versión no sabe queda sin dato (no
 * filtra), en vez de heredar lo del catálogo: esas fotos pueden mostrar otra cosa.
 */
export function aplicarVersion(referente: Referente, version: VersionReferente | null | undefined): Referente {
  if (!version || version.referenteId !== referente.id) return referente;
  const { formality: _formality, formalityRange: _formalityRange, graphics: _graphics, ...original } = referente;
  return { ...original, ...version.estilo };
}
