/**
 * Las candidatas de un referente como se le muestran a quien elige, y cómo se reconocen cuando vuelven elegidas. Funciones
 * puras.
 */
import type { LookReferente } from '../../domain/entities/Referente';
import type { FotoCandidata } from '../../domain/entities/VersionReferente';
import { idDeFoto } from '../../domain/services/idDeFoto';
import { aLook, clavesDeFoto, primeroLosLooks } from './candidatasLooks';
import type { CandidataLook } from './contract';

/** Primero las que eligió la IA para la ficha, en su orden; después las demás, y al final las de "Buscar más fotos". */
export function fotosParaElegir(
  looks: readonly LookReferente[],
  candidatas: readonly CandidataLook[],
  extra: readonly CandidataLook[],
): FotoCandidata[] {
  const ordenadas = [...primeroLosLooks(looks, candidatas), ...extra];
  const vistas = new Set<string>();
  return ordenadas.flatMap((candidata) => {
    const claves = clavesDeFoto(candidata);
    if (claves.some((clave) => vistas.has(clave))) return [];
    claves.forEach((clave) => vistas.add(clave));
    return [{ id: idDeFoto(candidata.url), ...aLook(candidata) }];
  });
}

/** Las elegidas, en ese orden. null = alguna no es candidata de ese referente. */
export function fotosElegidas(ids: readonly string[], candidatas: readonly CandidataLook[], extra: readonly CandidataLook[]): LookReferente[] | null {
  // Si una está en las dos listas vale la de `candidatas`: es la que se renueva, así que su miniatura todavía anda.
  const porId = new Map([...extra, ...candidatas].map((candidata) => [idDeFoto(candidata.url), candidata]));
  const elegidas = ids.flatMap((id) => porId.get(id) ?? []);
  return elegidas.length === ids.length ? elegidas.map(aLook) : null;
}
