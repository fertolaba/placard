import { GARMENT_CUTS, isCalzadoTipo, isEstampado, isMaterial, MAX_SECONDARY_COLORS } from '../entities/Garment';
import {
  LUGARES_DE_LOOK,
  MAX_LARGO_NOMBRE_DE_PRENDA,
  MAX_PRENDAS_DE_FOTO,
  MIN_PRENDAS_DE_FOTO,
  SUBTIPOS_DE_TIPO,
  TIPOS_DE_PRENDA,
  type LugarDeLook,
  type PrendaDeFoto,
  type TipoDePrenda,
} from '../entities/PrendaDeFoto';
import { limpiarTextoFicha } from './fichaReferente';
import { colorNamed, type GarmentColor } from './garmentColors';

/** Los cortes que puede tener una prenda de una foto. Los del torso son los de "arriba": un top no tiene ninguno propio. */
export function cortesDePrendaDeFoto(lugar: LugarDeLook, tipo: TipoDePrenda): readonly string[] {
  if (lugar === 'calzado') return GARMENT_CUTS.calzado;
  if (lugar === 'abajo') return tipo === 'pollera' ? GARMENT_CUTS.pollera : GARMENT_CUTS.abajo;
  return GARMENT_CUTS.arriba;
}

/** Una prenda como llega, sin confiar en ningún valor. Los nombres son los del esquema que se le pide a la IA. */
interface PrendaCruda {
  lugar?: unknown;
  tipo?: unknown;
  nombre?: unknown;
  color?: unknown;
  secundarios?: unknown;
  corte?: unknown;
  estampado?: unknown;
  calzado_tipo?: unknown;
  material?: unknown;
  subtipo?: unknown;
}

const elementosDe = (valor: unknown): unknown[] => (Array.isArray(valor) ? valor : []);
const objetoDe = (valor: unknown): Record<string, unknown> =>
  typeof valor === 'object' && valor !== null ? (valor as Record<string, unknown>) : {};

/** Los colores como se dicen al hablar de ropa: "negras", "azul marino", "de color crudo", "blanca y roja". */
const COLOR_DICHO =
  '(?:negr[oa]|blanc[oa]|crud[oa]|roj[oa]|amarill[oa]|rosad[oa]|rosa|gris(?:es)?|azul(?:es)?|coral(?:es)?|marr[óo]n(?:es)?|beige|camel|celeste|turquesa|menta|verde|fucsia|bordó|terracota|mostaza|naranja|lila|violeta)s?' +
  '(?: (?:oscur[oa]|clar[oa]|pastel|marino|denim|oliva|botella|militar|agua|petróleo)s?)?';
const COLOR_EN_UN_NOMBRE = new RegExp(` (?:(?:de|en) )?(?:color )?${COLOR_DICHO}(?:(?:,| y| con) ${COLOR_DICHO})*(?=[ ,]|$)`, 'gi');
const CONECTOR_AL_FINAL = /(?:,| (?:a|de|con|en|y))+$/i;

/**
 * El color ya va aparte: si la IA lo repite en el nombre, se saca ("Campera negra de cuero" → "Campera de cuero"). Un nombre
 * largo se corta entre palabras, y no puede terminar en "de" ni en "con".
 */
function nombreCorto(valor: unknown): string {
  const sinColor = limpiarTextoFicha(valor, MAX_LARGO_NOMBRE_DE_PRENDA * 4).replace(COLOR_EN_UN_NOMBRE, '');
  const entero = sinColor.length <= MAX_LARGO_NOMBRE_DE_PRENDA ? sinColor : sinColor.slice(0, MAX_LARGO_NOMBRE_DE_PRENDA + 1).replace(/\s\S*$/, '');
  const nombre = entero.slice(0, MAX_LARGO_NOMBRE_DE_PRENDA).replace(CONECTOR_AL_FINAL, '');
  return nombre.charAt(0).toUpperCase() + nombre.slice(1);
}

/** null = no se sabe qué es o de qué color: no se puede comparar. Un dato opcional fuera de su lista se descarta solo. */
function aPrendaDeFoto(cruda: PrendaCruda): PrendaDeFoto | null {
  const tiposDe = (uno: LugarDeLook): readonly TipoDePrenda[] => TIPOS_DE_PRENDA[uno];
  const tipo = LUGARES_DE_LOOK.flatMap(tiposDe).find((uno) => uno === cruda.tipo);
  // Si no coinciden manda el tipo, que dice más: unas zapatillas anotadas en "abajo" son calzado. Una de torso va en "arriba".
  const posibles = LUGARES_DE_LOOK.filter((uno) => tipo && tiposDe(uno).includes(tipo));
  const lugar = posibles.find((uno) => uno === cruda.lugar) ?? posibles.at(-1);
  const color = colorNamed(cruda.color);
  const nombre = nombreCorto(cruda.nombre);
  if (!lugar || !tipo || !color || nombre === '') return null;

  const secundarios: GarmentColor[] = [];
  for (const uno of elementosDe(cruda.secundarios).map(colorNamed)) {
    if (!uno || uno.name === color.name || secundarios.includes(uno)) continue;
    if (secundarios.push(uno) === MAX_SECONDARY_COLORS) break;
  }
  const corte = cortesDePrendaDeFoto(lugar, tipo).find((uno) => uno === cruda.corte);
  const subtipo = SUBTIPOS_DE_TIPO[tipo].find((uno) => uno === cruda.subtipo);
  return {
    lugar,
    tipo,
    nombre,
    color,
    secundarios,
    ...(corte ? { corte } : {}),
    ...(isEstampado(cruda.estampado) ? { estampado: cruda.estampado } : {}),
    ...(lugar === 'calzado' && isCalzadoTipo(cruda.calzado_tipo) ? { calzadoTipo: cruda.calzado_tipo } : {}),
    ...(subtipo ? { subtipo } : {}),
    ...(isMaterial(cruda.material) ? { material: cruda.material } : {}),
  };
}

/** Si hay de más, sale la última del lugar que más tiene: así nunca se pierde el único pantalón ni el calzado. */
function sinLasDeMas(prendas: readonly PrendaDeFoto[]): PrendaDeFoto[] {
  const quedan = [...prendas];
  while (quedan.length > MAX_PRENDAS_DE_FOTO) {
    const lugares = quedan.map((prenda) => prenda.lugar);
    const cuantas = (lugar: LugarDeLook) => lugares.filter((uno) => uno === lugar).length;
    const masLleno = LUGARES_DE_LOOK.reduce((mayor, lugar) => (cuantas(lugar) > cuantas(mayor) ? lugar : mayor));
    quedan.splice(lugares.lastIndexOf(masLleno), 1);
  }
  return quedan;
}

/** De la capa de afuera a los pies, sin repetidas, con un solo calzado y hasta MAX_PRENDAS_DE_FOTO. Vacía = no alcanza para un look. */
function ordenarPrendas(prendas: readonly PrendaDeFoto[]): PrendaDeFoto[] {
  const vistas = new Set<string>();
  const unicas = LUGARES_DE_LOOK.flatMap((lugar) => prendas.filter((prenda) => prenda.lugar === lugar)).filter((prenda) => {
    // Sin el lugar: la misma campera anotada como "abrigo" y como "arriba" es una sola.
    const clave = prenda.lugar === 'calzado' ? 'calzado' : [prenda.tipo, prenda.nombre.toLowerCase(), prenda.color.name].join('|');
    return !vistas.has(clave) && vistas.add(clave);
  });
  return unicas.length < MIN_PRENDAS_DE_FOTO ? [] : sinLasDeMas(unicas);
}

/**
 * La respuesta de la IA, ya leída como JSON: { prendas: [...] }. Vacía = en la foto no se distingue la ropa. null = no se entiende,
 * o vino con prendas que no sirven y por eso no alcanza: guardarla como vacía dejaría esa foto así para todos.
 */
export function parsePrendasDeFoto(raw: unknown): PrendaDeFoto[] | null {
  const { prendas } = objetoDe(raw);
  if (!Array.isArray(prendas)) return null;
  const leidas = prendas.map((una) => aPrendaDeFoto(objetoDe(una)));
  const ordenadas = ordenarPrendas(leidas.flatMap((una) => una ?? []));
  return ordenadas.length === 0 && leidas.includes(null) ? null : ordenadas;
}

/** Lo mismo, como quedó guardado en la base: con la forma de PrendaDeFoto[]. null = no es una lista. */
export function leerPrendasGuardadas(raw: unknown): PrendaDeFoto[] | null {
  if (!Array.isArray(raw)) return null;
  const nombreDeColor = (valor: unknown) => objetoDe(valor).name;
  return ordenarPrendas(
    raw.flatMap((una) => {
      const { color, secundarios, calzadoTipo, ...resto } = objetoDe(una);
      const cruda = { ...resto, color: nombreDeColor(color), secundarios: elementosDe(secundarios).map(nombreDeColor), calzado_tipo: calzadoTipo };
      return aPrendaDeFoto(cruda) ?? [];
    }),
  );
}
