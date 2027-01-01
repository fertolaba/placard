import { MAX_NOMBRE_DE_MODELO, type ModeloEncontrado } from '../entities/ModeloDeCalzado';
import { enPalabras } from './nombreCoincide';

/** "990 v6" es "990v6", y unas "Nike Air Jordan 1" son las "Jordan 1": cada uno lo escribe a su manera. */
function palabrasDelModelo(texto: string): string[] {
  const palabras = enPalabras(texto.replace(/(\d)(v\d)/gi, '$1 $2'));
  return palabras.includes('jordan') ? palabras.filter((palabra) => palabra !== 'nike' && palabra !== 'air') : palabras;
}

/** Si el nombre tiene todas las palabras del modelo, en cualquier orden: "Mis Dunk Low de Nike" ya dice "Nike Dunk Low". */
export function diceElModelo(nombre: string, modelo: string): boolean {
  const palabras = new Set(palabrasDelModelo(nombre));
  const delModelo = palabrasDelModelo(modelo);
  return delModelo.length > 0 && delModelo.every((palabra) => palabras.has(palabra));
}

/** Si la marca y la línea que vio la IA son las de lo encontrado, aunque uno de los dos diga más que el otro. */
export const esElMismoModelo = (uno: string, otro: string): boolean => diceElModelo(uno, otro) || diceElModelo(otro, uno);

/** Junta palabras hasta donde entran en un nombre: nunca queda una por la mitad. */
export function recortarPorPalabra(texto: string, max: number = MAX_NOMBRE_DE_MODELO): string {
  let corto = '';
  for (const palabra of texto.split(/\s+/).filter((una) => una !== '')) {
    const siguiente = corto === '' ? palabra : `${corto} ${palabra}`;
    if (siguiente.length > max) break;
    corto = siguiente;
  }
  return corto;
}

/** El nombre para preguntar en la ficha; null si no hay, ya se contestó o la prenda ya se llama así. */
export function nombreParaPreguntar(nombreActual: string, encontrado: ModeloEncontrado | null): string | null {
  if (!encontrado || encontrado.nombre === null || encontrado.respuesta !== null) return null;
  return diceElModelo(nombreActual, encontrado.nombre) ? null : encontrado.nombre;
}
