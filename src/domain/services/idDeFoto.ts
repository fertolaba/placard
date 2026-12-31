const LARGO_ID_DE_FOTO = 14; // 53 bits en hexadecimal
const ID_DE_FOTO = new RegExp(`^[0-9a-f]{${LARGO_ID_DE_FOTO}}$`);

/**
 * El id de una foto de la web sale siempre igual de su dirección, así que no hace falta guardarlo (el cálculo es cyrb53). No
 * protege nada: solo sirve para encontrarla entre las de ese referente, y el que no está ahí no vale. Lo calculan igual la app
 * y la función: entre las dos nunca viaja la dirección.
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
