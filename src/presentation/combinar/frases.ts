import { CATEGORY_ZONE, esCategoriaDeRopa, type ZonaDeLook, type Garment } from '../../domain/entities/Garment';
import type { TipoDePrenda } from '../../domain/entities/PrendaDeFoto';
import type { OpcionesParaPrenda } from '../../domain/services/combinarPrenda';
import { enPalabras } from '../../domain/services/nombreCoincide';
import { nombreConColor } from '../../domain/services/nombreDePrenda';
import { enMedioDeFrase, esTipoDePrenda, loDeAdelante, LUGAR_DE_ZONA, vaConTus } from '../../domain/services/nombreEnFrase';
import { tipoDeGarment } from '../../domain/services/tipoDePrenda';

/**
 * El nombre de la prenda. Los que pone la IA no dicen el color ("Remera", "Campera deportiva"): se le suma, porque si no todas las
 * opciones se leerían igual. A uno que ya dice algo más ("Remera de Boca") no se lo toca.
 */
function nombreDe(garment: Garment): string {
  const nombre = garment.name.trim();
  const tipo = tipoDeGarment(garment);
  const soloDiceQueEs = enPalabras(nombre).every((palabra) => esTipoDePrenda(palabra, garment) || /^deportiv[oa]s?$/.test(palabra));
  if (!tipo || !soloDiceQueEs || !esCategoriaDeRopa(garment.category)) return nombre;
  const color = { name: garment.colorName, hex: garment.colorHex };
  return nombreConColor({ lugar: LUGAR_DE_ZONA[CATEGORY_ZONE[garment.category]], tipo, nombre, color, secundarios: [] });
}

/** El nombre como va en el medio de una frase: "remera verde", pero "Nike Dunk". */
export const nombreEnFrase = (garment: Garment): string => enMedioDeFrase(garment, nombreDe(garment));

/** "Con tu remera verde", "Con tus zapatillas rojas". */
export function conTu(prenda: Garment): string {
  const adelante = loDeAdelante(prenda.name);
  if (adelante?.esArticulo) return `Con ${adelante.palabra} ${adelante.resto}`;
  if (adelante) return conTu({ ...prenda, name: adelante.resto });
  return `Con ${vaConTus(prenda) ? 'tus' : 'tu'} ${nombreEnFrase(prenda)}`;
}

/** Los que tienen un nombre más justo que el de su tipo. */
const MAS_JUSTO: Partial<Record<TipoDePrenda, string>> = { short: 'bermuda', botas: 'borcego', sandalias: 'ojota', zuecos: 'croc' };

/** Cómo se llaman todas, si son lo mismo: "bermuda", "zapatillas". Los tipos están escritos como se dicen: el calzado, en plural. */
function nombreEnComun(prendas: readonly Garment[]): string | null {
  const tipo = tipoDeGarment(prendas[0]);
  if (!tipo || prendas.some((garment) => tipoDeGarment(garment) !== tipo)) return null;
  const justo = MAS_JUSTO[tipo];
  if (justo && prendas.every(({ name, subtipo }) => subtipo === justo || enPalabras(name).some((palabra) => palabra.startsWith(justo)))) {
    return tipo.endsWith('s') ? `${justo}s` : justo;
  }
  return tipo === 'pantalon' ? 'pantalón' : tipo;
}

/** "2 pantalones", "1 par de zapatillas", "6 prendas de arriba". null = ninguna. */
function cuantas(zona: ZonaDeLook, prendas: readonly Garment[]): string | null {
  const total = prendas.length;
  if (total === 0) return null;
  const comun = nombreEnComun(prendas);
  if (zona === 'pies') {
    if (total === 1) return `1 par de ${comun ?? 'calzado'}`;
    return `${total} ${comun ?? 'pares de calzado'}`;
  }
  const deLaZona = zona === 'torso' ? 'prenda de arriba' : prendas.some(({ category }) => category === 'pollera') ? 'prenda de abajo' : 'pantalón';
  const nombre = comun ?? deLaZona;
  if (total === 1) return `1 ${nombre}`;
  return `${total} ${nombre === 'pantalón' ? 'pantalones' : nombre.replace(/^\S+/, '$&s')}`;
}

/** "Combina con 2 pantalones y 5 zapatillas que ya tenés". null = no combina con nada (ver loQueFalta). */
export function combinaConFrase({ combinaCon }: OpcionesParaPrenda): string | null {
  const partes = (['torso', 'piernas', 'pies'] as const).flatMap((zona) => cuantas(zona, combinaCon[zona]) ?? []);
  return partes.length > 0 ? `Combina con ${partes.join(' y ')} que ya tenés` : null;
}

export const NADA_LE_VA = 'No encontramos algo que le vaya del todo';

/** "Cargá un pantalón para ver con qué va". null = no falta ropa. */
export function loQueFalta({ falta }: OpcionesParaPrenda): string | null {
  const partes = [...(falta.includes('torso') ? ['una prenda de arriba'] : []), ...(falta.includes('piernas') ? ['un pantalón'] : [])];
  return partes.length > 0 ? `Cargá ${partes.join(' y ')} para ver con qué va` : null;
}
