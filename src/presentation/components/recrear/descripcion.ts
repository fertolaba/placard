import type { PrendaRecreada } from '../../../domain/entities/LookRecreado';

/** Lo que dice VoiceOver de la ropa armada: "Tu versión: Campera negra, Jean celeste. Falta: Zapatos." */
export function describirTuVersion(prendas: readonly PrendaRecreada[]): string {
  const tengo = prendas.flatMap(({ garment }) => (garment ? [garment.name] : []));
  const faltan = prendas.flatMap(({ garment, original }) => (garment ? [] : [original.nombre]));
  const version = tengo.length > 0 ? `Tu versión: ${tengo.join(', ')}.` : 'Tu versión, todavía sin prendas.';
  if (faltan.length === 0) return version;
  return `${version} ${faltan.length === 1 ? 'Falta' : 'Faltan'}: ${faltan.join(', ')}.`;
}
