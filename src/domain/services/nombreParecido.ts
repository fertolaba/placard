/**
 * Cuándo lo escrito es un nombre con un error de tipeo: "rauw alejndro" es Rauw Alejandro y "playboy carti", Playboi Carti.
 * Lo usa la app con los artistas que ya conoce; con los de internet, de los errores se ocupa Wikipedia.
 */
import { enPalabras } from './nombreCoincide';

/** Cuántas letras pueden estar mal. En una palabra corta, ninguna: con una distinta ya es otro nombre. */
const erroresPermitidos = (escrita: string) => (escrita.length < 5 ? 0 : escrita.length < 9 ? 1 : 2);

/** Las letras que se confunden al empezar un nombre: "carol g" es Karol G. Otra inicial ya es otra persona. */
const SUENAN_IGUAL = ['ckq', 'csz', 'bv', 'gj', 'iy'];
const empiezanIgual = (una: string, otra: string) =>
  una[0] === otra[0] || SUENAN_IGUAL.some((letras) => letras.includes(una[0]) && letras.includes(otra[0]));

/**
 * Cuántas letras hay que cambiar, sumar, sacar o dar vuelta para que lo escrito sea el comienzo de la palabra. El comienzo y no
 * la palabra entera porque se busca mientras se escribe.
 */
function erroresHastaElComienzo(escrita: string, palabra: string): number {
  let anterior: number[] = [];
  let fila = Array.from({ length: palabra.length + 1 }, (_, j) => j);
  for (let i = 1; i <= escrita.length; i += 1) {
    const siguiente = [i];
    for (let j = 1; j <= palabra.length; j += 1) {
      const distinta = escrita[i - 1] === palabra[j - 1] ? 0 : 1;
      siguiente[j] = Math.min(fila[j] + 1, siguiente[j - 1] + 1, fila[j - 1] + distinta);
      const alReves = i > 1 && j > 1 && escrita[i - 1] === palabra[j - 2] && escrita[i - 2] === palabra[j - 1];
      if (alReves) siguiente[j] = Math.min(siguiente[j], anterior[j - 2] + 1);
    }
    anterior = fila;
    fila = siguiente;
  }
  return Math.min(...fila);
}

/** Los errores de una palabra; null = son demasiados: es otra. */
function erroresDe(escrita: string, palabra: string): number | null {
  if (!empiezanIgual(escrita, palabra)) return null;
  const errores = erroresHastaElComienzo(escrita, palabra);
  return errores <= erroresPermitidos(escrita) ? errores : null;
}

const elMenor = (errores: readonly (number | null)[]): number | null =>
  errores.reduce((menor, uno) => (uno !== null && (menor === null || uno < menor) ? uno : menor), null);

/**
 * Cuántas letras mal tiene lo escrito para ser ese nombre; null = no se le parece. Cada palabra escrita tiene que parecerse a
 * una del nombre. Los espacios de más o de menos no cuentan: "jbalvin" es J Balvin.
 */
export function erroresDeTipeo(nombre: string, texto: string): number | null {
  const delNombre = enPalabras(nombre);
  const escritas = enPalabras(texto);
  if (delNombre.length === 0 || escritas.length === 0) return null;
  const porPalabra = escritas.map((escrita) => elMenor(delNombre.map((palabra) => erroresDe(escrita, palabra))));
  const separadas = porPalabra.reduce<number | null>((suma, uno) => (suma === null || uno === null ? null : suma + uno), 0);
  return elMenor([separadas, erroresDe(escritas.join(''), delNombre.join(''))]);
}
