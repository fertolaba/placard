/**
 * Cuándo un nombre es el que se escribió. Lo usan la app (para lo que ya conoce) y la función del buscador (para lo que
 * encuentra en Wikipedia): con el mismo criterio, las dos listas nunca se contradicen.
 */

/** Las palabras de un texto, sin tildes, mayúsculas ni signos. El "$" es una "s": "A$AP Rocky" → ["asap", "rocky"]. */
export const enPalabras = (texto: string): string[] =>
  texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\$/g, 's')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((palabra) => palabra !== '');

/** Si cada palabra escrita es el comienzo de alguna del nombre: "bad bun" y "bunny" van con "Bad Bunny". */
export function nombreCoincide(nombre: string, texto: string): boolean {
  const delNombre = enPalabras(nombre);
  const escritas = enPalabras(texto);
  return escritas.length > 0 && escritas.every((escrita) => delNombre.some((palabra) => palabra.startsWith(escrita)));
}

/** Si es el nombre completo y no solo una parte: "rosalia" es "Rosalía", pero no "Rosalía Lombardo". */
export const esElMismoNombre = (nombre: string, texto: string): boolean => {
  const palabras = enPalabras(nombre).join(' ');
  return palabras !== '' && palabras === enPalabras(texto).join(' ');
};
