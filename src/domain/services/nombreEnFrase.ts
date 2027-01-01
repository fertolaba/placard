import { CATEGORY_ZONE, esCategoriaDeRopa, type ZonaDeLook, type Garment, type GarmentCategory } from '../entities/Garment';
import type { LugarDeLook } from '../entities/PrendaDeFoto';
import { enPalabras } from './nombreCoincide';
import { concordanciaDe } from './nombreDePrenda';
import { tipoDeGarment } from './tipoDePrenda';

export const LUGAR_DE_ZONA = { torso: 'arriba', piernas: 'abajo', pies: 'calzado' } as const satisfies Record<ZonaDeLook, LugarDeLook & GarmentCategory>;

/** Nombres propios que para tipoDeGarment también dicen qué prenda es: conservan la mayúscula. */
const MARCAS = new Set('samba jordan dunk converse vans superstar gazelle nike adidas puma birkenstock timberland martens tech'.split(' '));
/** Empiezan el nombre de una prenda, pero no alcanzan para saber de qué tipo es. */
const OTRAS_PALABRAS = new Set(['crop', 'lencero', 'calzado', 'par', 'prenda']);

const primeraPalabra = ({ name }: Garment): string => enPalabras(name)[0] ?? '';
const esMarca = (palabra: string): boolean => MARCAS.has(palabra) || MARCAS.has(palabra.replace(/s$/, ''));

/** "remera", "bermuda", "zapatillas": sí. "Nike", "Fila", "Mis": no. */
export function esTipoDePrenda(palabra: string, { category, ...resto }: Garment): boolean {
  if (esMarca(palabra) || !esCategoriaDeRopa(category)) return false;
  if (OTRAS_PALABRAS.has(palabra)) return true;
  // Sin los demás datos: tiene que alcanzar con la palabra.
  const sola: Garment = {
    ...resto,
    name: palabra,
    category: LUGAR_DE_ZONA[CATEGORY_ZONE[category]],
    subtipo: undefined,
    calzadoTipo: undefined,
    formalidad: undefined,
    sporty: false,
    classic: false,
  };
  return tipoDeGarment(sola) !== null;
}

/** Si el nombre empieza por qué es: en el medio de una frase va "remera verde", pero "Nike Dunk". */
export const empiezaPorLoQueEs = (garment: Garment): boolean => esTipoDePrenda(primeraPalabra(garment), garment);

/** Si va con "tus". Con una marca, manda lo que es: "tus Fila", pero "tu Adidas negra" si es una campera. */
export function vaConTus(garment: Garment): boolean {
  const primera = primeraPalabra(garment);
  if (garment.category === 'calzado' && !esTipoDePrenda(primera, garment)) return true;
  return !esMarca(primera) && concordanciaDe(garment.name, tipoDeGarment(garment)).plural;
}
