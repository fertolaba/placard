import type { LookRecreado, Parecido, ResultadoDelLook } from '../../domain/entities/LookRecreado';
import type { PrendaDeFoto } from '../../domain/entities/PrendaDeFoto';
import { conArticulo, enMinuscula, esPlural, nombreConColor } from '../../domain/services/nombreDePrenda';

export const ETIQUETA_DE_PARECIDO: Record<Parecido, string> = {
  'casi-igual': 'Casi igual',
  parecida: 'Parecida',
  reemplazo: 'Reemplazo',
};

/** La nota, sin repetir la etiqueta que ya va al lado: de "Casi igual, más ancho" queda "Más ancho". null = no hay nada que agregar. */
export function diferenciaEnFila(parecido: Parecido, nota: string | null): string | null {
  const etiqueta = ETIQUETA_DE_PARECIDO[parecido];
  const resto = nota?.startsWith(etiqueta) ? nota.slice(etiqueta.length).replace(/^, /, '') : nota;
  return resto ? resto.charAt(0).toUpperCase() + resto.slice(1) : null;
}

const TITULOS: Record<ResultadoDelLook, string> = {
  completo: 'Lo tenés completo',
  'muy-cerca': 'Estás muy cerca',
  'buen-camino': 'Vas por buen camino',
  lejos: 'Este te queda lejos',
};

export const tituloDelLook = ({ resultado }: LookRecreado): string => TITULOS[resultado];

/** Con tres o más, nombrarlas no entra en una línea. */
const FALTANTES_CON_NOMBRE = 2;

/** "Tenés 2 de 3. Te faltan los zapatos negros." */
export function lineaDelLook({ tengo, total, faltantes }: LookRecreado): string {
  const cuenta = `Tenés ${tengo} de ${total}.`;
  if (faltantes.length === 0) return cuenta;
  if (faltantes.length > FALTANTES_CON_NOMBRE) return `${cuenta} Te faltan ${faltantes.length} prendas.`;
  const verbo = faltantes.length > 1 || esPlural(faltantes[0]) ? 'faltan' : 'falta';
  return `${cuenta} Te ${verbo} ${faltantes.map((prenda) => conArticulo(prenda)).join(' y ')}.`;
}

/** Debajo de un reemplazo: "Por el buzo medio cierre". */
export const queReemplaza = (prenda: PrendaDeFoto): string => `Por ${conArticulo(prenda, { color: false })}`;

/** En la hoja para cambiar una prenda: "Primero, lo más parecido a sus zapatos negros". */
export const ayudaParaElegir = (prenda: PrendaDeFoto): string =>
  `Primero, lo más parecido a ${esPlural(prenda) ? 'sus' : 'su'} ${enMinuscula(nombreConColor(prenda))}`;

/** Se dice "estas zapatillas" y también "estos jeans": va siempre en femenino, por "prendas". */
export function botonUsar({ lugar, tipo }: PrendaDeFoto): string {
  const deAPares = lugar === 'calzado' || (lugar === 'abajo' && tipo !== 'pollera');
  return deAPares ? 'Usar estas' : 'Usar esta';
}
