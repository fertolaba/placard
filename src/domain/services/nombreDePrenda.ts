import type { LugarDeLook, PrendaDeFoto, TipoDePrenda } from '../entities/PrendaDeFoto';
import { enPalabras } from './nombreCoincide';

/** Cómo concuerda lo que acompaña a una prenda: "las zapatillas negras". */
export interface Concordancia {
  femenino: boolean;
  plural: boolean;
}

/** Las que no siguen la regla de concordanciaDe. */
const EXCEPCIONES: Record<string, Concordancia> = {
  crocs: { femenino: true, plural: true },
  mocasin: { femenino: false, plural: false },
  botin: { femenino: false, plural: false },
  botines: { femenino: false, plural: true },
  rompevientos: { femenino: false, plural: false },
  cortavientos: { femenino: false, plural: false },
  anorak: { femenino: false, plural: false },
  jersey: { femenino: false, plural: false },
};

const terminaEnA = (palabra: string) => /as?$/.test(palabra);

/**
 * Sale de la primera palabra: "Campera de cuero" es femenina. Si termina en consonante no alcanza para saberlo ("Jean", "Bomber",
 * "Vans") y decide el tipo, que está escrito igual que se dice: "campera", "zapatillas". Sin tipo, es "la prenda".
 */
export function concordanciaDe(nombre: string, tipo: TipoDePrenda | null): Concordancia {
  const palabra = enPalabras(nombre)[0] ?? '';
  if (EXCEPCIONES[palabra]) return EXCEPCIONES[palabra];
  const delTipo = tipo ?? 'prenda';
  if (/[ao]s?$/.test(palabra)) return { femenino: terminaEnA(palabra), plural: palabra.endsWith('s') };
  return { femenino: terminaEnA(delTipo), plural: palabra.endsWith('s') || delTipo.endsWith('s') };
}

/** "negro" → "negras"; "gris" → "grises"; "más claro" → "más clara". */
export function concordar(adjetivo: string, { femenino, plural }: Concordancia): string {
  if (/[aeo]$/.test(adjetivo)) return `${femenino ? adjetivo.replace(/o$/, 'a') : adjetivo}${plural ? 's' : ''}`;
  return plural ? `${adjetivo.replace(/ón$/, 'on')}es` : adjetivo;
}

/** Los colores que son adjetivos. Los demás no cambian: son cosas ("camel", "mostaza") o vienen con otra palabra ("gris oscuro"). */
const COLORES_QUE_CONCUERDAN = new Set(
  ['negro', 'blanco', 'crudo', 'rojo', 'amarillo', 'gris', 'azul', 'marrón', 'celeste', 'verde', 'violeta'],
);

const concordanciaDePrenda = ({ nombre, tipo }: PrendaDeFoto) => concordanciaDe(nombre, tipo);

export const esPlural = (prenda: PrendaDeFoto): boolean => concordanciaDePrenda(prenda).plural;

export const enMinuscula = (texto: string): string => texto.charAt(0).toLowerCase() + texto.slice(1);

/** "Zapatos negros", "Jean ancho celeste", "Buzo gris oscuro". */
export function nombreConColor(prenda: PrendaDeFoto): string {
  const nombre = prenda.color.name.toLowerCase();
  const color = COLORES_QUE_CONCUERDAN.has(nombre) ? concordar(nombre, concordanciaDePrenda(prenda)) : nombre;
  // Por si a la IA se le escapó el color en el nombre: "Buzo negro negro" no.
  const yaLoDice = enPalabras(prenda.nombre).includes(enPalabras(color)[0]);
  return yaLoDice ? prenda.nombre : `${prenda.nombre} ${color}`;
}

/** "los zapatos negros"; sin el color, "los zapatos". */
export function conArticulo(prenda: PrendaDeFoto, { color = true }: { color?: boolean } = {}): string {
  const { femenino, plural } = concordanciaDePrenda(prenda);
  const articulo = femenino ? (plural ? 'las' : 'la') : plural ? 'los' : 'el';
  return `${articulo} ${enMinuscula(color ? nombreConColor(prenda) : prenda.nombre)}`;
}

const NOMBRE_DE_LUGAR: Record<LugarDeLook, string> = { abrigo: 'Abrigo', arriba: 'Arriba', abajo: 'Abajo', calzado: 'Calzado' };

export const nombreDeLugar = (lugar: LugarDeLook): string => NOMBRE_DE_LUGAR[lugar];
