/**
 * Las candidatas de un referente como se le muestran a quien elige, y cómo se reconocen cuando vuelven elegidas. Funciones
 * puras.
 */
import type { LookReferente } from '../../domain/entities/Referente';
import type { FotoCandidata } from '../../domain/entities/VersionReferente';
import { aLook, clavesDeFoto, primeroLosLooks } from './candidatasLooks';
import type { CandidataLook } from './contract';

const LARGO_ID_DE_FOTO = 14; // 53 bits en hexadecimal
const ID_DE_FOTO = new RegExp(`^[0-9a-f]{${LARGO_ID_DE_FOTO}}$`);

/**
 * El id de una foto sale siempre igual de su dirección, así que no se guarda (el cálculo es cyrb53). No protege nada: solo
 * sirve para encontrarla entre las candidatas de ese referente, y el que no está ahí no vale.
 */
export function idDeFoto(url: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < url.length; i++) {
    const codigo = url.charCodeAt(i);
    h1 = Math.imul(h1 ^ codigo, 2654435761);
    h2 = Math.imul(h2 ^ codigo, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(LARGO_ID_DE_FOTO, '0');
}

/** Una dirección nunca tiene esta forma. */
export const esIdDeFoto = (valor: unknown): valor is string => typeof valor === 'string' && ID_DE_FOTO.test(valor);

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
