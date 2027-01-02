import { CATEGORY_ZONE, type ColorSecundario, type Garment } from '../entities/Garment';
import { hexToHsl, isNeutral, type Hsl, type LookColor } from './colorHarmony';
import { colorNamed, type GarmentColor } from './garmentColors';
import { enPalabras } from './nombreCoincide';

/**
 * La paleta efectiva de un look: los colores principales y también los secundarios vivos que ocupan una zona grande (el
 * rojo de unas Jordan blancas). Unas letras, un logo o unas costuras son un detalle: no cuentan como acento ni chocan.
 */

/** Un color vivo del look y de dónde sale. */
export interface PaletteAccent {
  color: GarmentColor;
  hsl: Hsl;
  garment: Garment;
  principal: boolean; // false = viene de los colores secundarios
}

/** Acentos del mismo tono (a ±ACCENT_GROUP_DISTANCE°), como el rojo de una remera y el de unas zapatillas. */
export interface AccentGroup {
  color: GarmentColor; // el que da nombre al grupo: el primer principal, o el primer secundario si no hay principal
  accents: PaletteAccent[];
  fromPrincipal: boolean; // al menos un acento del grupo es el color principal de una prenda
}

export interface PaletteEvaluation {
  groups: AccentGroup[];
  /** El color que se repite en el arriba y el calzado; null si no hay. */
  repeated: RepeatedColor | null;
  /** true = la idea no se propone: más de dos acentos, o dos que chocan (rojo con verde, por ejemplo). */
  discard: boolean;
  /** Un acento que solo está en los detalles y suma un segundo color al look: el match no llega a 90%. */
  offRule: boolean;
  reasons: string[];
}

/** Tonos a esta distancia o menos cuentan como el mismo acento ("verde" y "verde botella"). */
export const ACCENT_GROUP_DISTANCE = 30;
/** El match máximo de una idea con un acento fuera de su regla. */
export const OFF_RULE_MAX_MATCH = 89;
/** Dos principales a esta distancia o más son la regla de "Colores complementarios" que ya existe (ver explainOutfit). */
const COMPLEMENTARY_RULE_DISTANCE = 150;

export function hueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b);
  return Math.min(diff, 360 - diff);
}

/**
 * Neutros de la moda: los de isNeutral (negro, blanco, grises, beige, camel, verdes apagados) y además el denim
 * apagado, que en la ropa acompaña como un neutro.
 */
export function isFashionNeutral(hsl: Hsl): boolean {
  if (isNeutral(hsl)) return true;
  return hsl.h >= 195 && hsl.h <= 235 && hsl.s <= 0.35 && hsl.l >= 0.3 && hsl.l <= 0.65;
}

const DENIM_WORDS = new Set(['jean', 'jeans', 'denim']);

/** Si la prenda es de jean, por la tela, el subtipo o el nombre ("Bermuda de jean clara"). */
const isDenim = ({ material, subtipo, name }: Garment): boolean =>
  material === 'jean' || subtipo === 'jean' || subtipo === 'campera_de_jean' || enPalabras(name).some((word) => DENIM_WORDS.has(word));

/**
 * Si un color de esta prenda es neutro. La única fuente de verdad para los acentos, el puntaje y la explicación: los
 * neutros de la moda y, en una prenda de jean, cualquier azul o celeste (un jean gris o negro ya es neutro; uno rojo, no).
 */
export function isNeutralIn(garment: Garment, hsl: Hsl): boolean {
  if (hsl.h >= 190 && hsl.h <= 250 && isDenim(garment)) return true;
  if (!isFashionNeutral(hsl)) return false;
  // Una foto apagada no vuelve neutro a un verde: si la prenda se llama "Verde agua", manda el nombre.
  const principal = hexToHsl(garment.colorHex);
  const conNombre = colorNamed(garment.colorName);
  const esPrincipal = hsl.h === principal.h && hsl.s === principal.s && hsl.l === principal.l;
  return !(esPrincipal && conNombre && hueFamily(hsl.h) === 'verde' && !isFashionNeutral(hexToHsl(conNombre.hex)));
}

/** Si un secundario pesa como un acento. Sin zona guardada, en la ropa es un detalle y en el calzado una zona grande. */
const isLargeZone = (garment: Garment, { zona }: ColorSecundario): boolean => (zona ? zona === 'grande' : garment.category === 'calzado');

/** Los acentos de una prenda: su color principal si es vivo, y sus secundarios vivos de zona grande y de otro tono que el principal. */
export function garmentAccents(garment: Garment): PaletteAccent[] {
  const accents: PaletteAccent[] = [];
  const principal = hexToHsl(garment.colorHex);
  if (!isNeutralIn(garment, principal)) {
    accents.push({ color: { name: garment.colorName, hex: garment.colorHex }, hsl: principal, garment, principal: true });
  }
  for (const color of garment.secondaryColors) {
    if (!isLargeZone(garment, color)) continue;
    const hsl = hexToHsl(color.hex);
    if (isNeutralIn(garment, hsl)) continue;
    if (accents.some((accent) => hueDistance(accent.hsl.h, hsl.h) <= ACCENT_GROUP_DISTANCE)) continue; // un tono que la prenda ya aporta
    accents.push({ color, hsl, garment, principal: false });
  }
  return accents;
}

/** Agrupa los acentos del look por tono. Los principales van primero, así le dan nombre al grupo. */
export function accentGroups(garments: readonly Garment[]): AccentGroup[] {
  const all = garments.flatMap(garmentAccents);
  const ordered = [...all.filter((accent) => accent.principal), ...all.filter((accent) => !accent.principal)];
  const groups: AccentGroup[] = [];
  for (const accent of ordered) {
    const group = groups.find((item) => hueDistance(item.accents[0].hsl.h, accent.hsl.h) <= ACCENT_GROUP_DISTANCE);
    if (group) {
      group.accents.push(accent);
      group.fromPrincipal ||= accent.principal;
    } else {
      groups.push({ color: accent.color, accents: [accent], fromPrincipal: accent.principal });
    }
  }
  return groups;
}

type HueFamily = 'rojo' | 'naranja' | 'amarillo' | 'verde' | 'azul' | 'violeta' | 'rosa';

/** Familia de un tono, como se nombran en la ropa (el círculo HSL pone el rojo y el verde a solo ~130°). */
export function hueFamily(h: number): HueFamily {
  if (h < 15 || h >= 350) return 'rojo';
  if (h < 40) return 'naranja';
  if (h < 70) return 'amarillo';
  if (h < 170) return 'verde';
  if (h < 250) return 'azul';
  if (h < 295) return 'violeta';
  return 'rosa';
}

/** El grupo con el que se nombra un color. Un marrón no es un naranja, y un verde oliva no es un gris, aunque los números se parezcan. */
export function grupoDeColor(hex: string): HueFamily | 'neutro' {
  const hsl = hexToHsl(hex);
  const familia = hueFamily(hsl.h);
  return isNeutral(hsl) && familia !== 'verde' ? 'neutro' : familia;
}

/**
 * Las familias con las que se compara el color principal entre prendas: un turquesa va con los verdes y con los azules. Salen del
 * nombre del color y no del tono exacto de la foto: un bordó puede medir como un rosa y un marrón como un naranja.
 */
function familiesOf({ colorName, colorHex }: Garment): readonly HueFamily[] {
  const hex = colorNamed(colorName)?.hex ?? colorHex;
  const { h } = hexToHsl(hex);
  if (h >= 170 && h < 190) return ['azul', 'verde'];
  const group = grupoDeColor(hex);
  return group === 'neutro' ? [] : [group];
}

/** El arriba y el calzado con el mismo color principal: une el look de punta a punta. */
export interface RepeatedColor {
  top: Garment;
  shoe: Garment;
  /** "Bordó" si los dos se llaman igual; si no, la familia que comparten ("Verde" para un verde y un turquesa). */
  name: string;
}

/** El color que repiten el arriba y el calzado. null si alguno es neutro o no son de la misma familia. */
export function repeatedColor(garments: readonly Garment[]): RepeatedColor | null {
  const top = garments.find((garment) => CATEGORY_ZONE[garment.category] === 'torso');
  const shoe = garments.find((garment) => CATEGORY_ZONE[garment.category] === 'pies');
  if (!top || !shoe) return null;
  if ([top, shoe].some((garment) => isNeutralIn(garment, hexToHsl(garment.colorHex)))) return null;
  if (top.colorName.toLowerCase() === shoe.colorName.toLowerCase()) return { top, shoe, name: top.colorName };
  const family = familiesOf(top).find((item) => familiesOf(shoe).includes(item));
  return family ? { top, shoe, name: family.charAt(0).toUpperCase() + family.slice(1) } : null;
}

/** Complementarios saturados que chocan cuando aparecen en prendas distintas. */
const CLASHING_FAMILIES: readonly [HueFamily, HueFamily][] = [
  ['rojo', 'verde'],
  ['azul', 'naranja'],
  ['violeta', 'amarillo'],
];

function clash(a: AccentGroup, b: AccentGroup, repeated: RepeatedColor | null): boolean {
  const [familyA, familyB] = [hueFamily(a.accents[0].hsl.h), hueFamily(b.accents[0].hsl.h)];
  if (!CLASHING_FAMILIES.some(([x, y]) => (familyA === x && familyB === y) || (familyA === y && familyB === x))) return false;
  // Si el arriba y el calzado comparten el color, los otros colores que traen no chocan entre ellos.
  const excused = (x: PaletteAccent, y: PaletteAccent) => x.garment === repeated?.shoe && y.garment === repeated.top;
  // Tienen que venir de prendas distintas: una camiseta roja y verde es una sola prenda pensada así.
  const acrossGarments = a.accents.some((x) => b.accents.some((y) => x.garment.id !== y.garment.id && !excused(x, y) && !excused(y, x)));
  if (!acrossGarments) return false;
  // La regla "Colores complementarios" del catálogo ya existe para dos protagonistas opuestos (por ejemplo, azul y
  // naranja): se respeta solo si los dos son colores principales y están opuestos de verdad.
  const principalA = a.accents.find((accent) => accent.principal);
  const principalB = b.accents.find((accent) => accent.principal);
  return !(principalA && principalB && hueDistance(principalA.hsl.h, principalB.hsl.h) >= COMPLEMENTARY_RULE_DISTANCE);
}

/** Si la paleta del look se sostiene, contando los secundarios vivos de zona grande de todas las prendas. */
export function evaluatePalette(garments: readonly Garment[]): PaletteEvaluation {
  const repeated = repeatedColor(garments);
  const groups = accentGroups(garments);
  const reasons: string[] = [];
  let discard = false;

  // Un calzado que repite el color del arriba no suma acentos: ni un turquesa junto a un verde ni, si el resto de la ropa es neutra,
  // los otros colores que trae. Con un pantalón de color ya serían demasiados.
  const calm = garments.every((garment) => garment === repeated?.top || garment === repeated?.shoe || garmentAccents(garment).length === 0);
  const isExtra = ({ garment, principal }: PaletteAccent) => garment === repeated?.shoe && (principal || calm);
  const counted = groups.filter((group) => !group.accents.every(isExtra));
  if (counted.length > 2) {
    discard = true;
    reasons.push(`Tiene demasiados acentos: ${counted.map((group) => group.color.name.toLowerCase()).join(', ')}`);
  }
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      if (clash(groups[i], groups[j], repeated)) {
        discard = true;
        reasons.push(`El ${groups[i].color.name.toLowerCase()} y el ${groups[j].color.name.toLowerCase()} chocan`);
      }
    }
  }
  // Con dos acentos, uno que solo está en los secundarios queda fuera de la regla de la idea.
  const offRule = counted.length === 2 && counted.some((group) => !group.fromPrincipal);
  return { groups, repeated, discard, offRule, reasons };
}

/** Los colores que se ven en la carta: el principal de cada prenda y, después, sus secundarios vivos de zona grande. */
export function paletteDots(garments: readonly Garment[]): GarmentColor[] {
  return garments.flatMap((garment) => [
    { name: garment.colorName, hex: garment.colorHex },
    ...garmentAccents(garment)
      .filter((accent) => !accent.principal)
      .map((accent) => accent.color),
  ]);
}

/** Cuánto pesa un color en el look según dónde está. */
const PESO = { principal: 6, grande: 3, detalle: 1 } as const;

export interface ColorConPeso extends GarmentColor {
  parte: number; // de 0 a 1: todas suman 1
}

/** Todos los colores del look, del que más pesa al que menos. Uno que se repite en varias prendas suma lo de cada una. */
export function pesosDePaleta(garments: readonly Garment[]): ColorConPeso[] {
  const pesos = new Map<string, { color: GarmentColor; peso: number }>();
  const sumar = ({ name, hex }: GarmentColor, peso: number) => {
    const clave = name.toLowerCase();
    const anterior = pesos.get(clave);
    pesos.set(clave, { color: anterior?.color ?? { name, hex }, peso: (anterior?.peso ?? 0) + peso });
  };
  for (const { colorName, colorHex } of garments) sumar({ name: colorName, hex: colorHex }, PESO.principal);
  for (const garment of garments) {
    for (const color of garment.secondaryColors) sumar(color, isLargeZone(garment, color) ? PESO.grande : PESO.detalle);
  }
  const todos = [...pesos.values()];
  const total = todos.reduce((suma, { peso }) => suma + peso, 0);
  return todos.sort((a, b) => b.peso - a.peso).map(({ color, peso }) => ({ ...color, parte: peso / total }));
}

/** Los colores con los que se califica la armonía: los principales más los secundarios vivos, y si cada uno es neutro. */
export function paletteColors(garments: readonly Garment[]): LookColor[] {
  return garments.flatMap((garment) => {
    const hsl = hexToHsl(garment.colorHex);
    const secondary = garmentAccents(garment).filter((accent) => !accent.principal);
    return [{ hsl, neutral: isNeutralIn(garment, hsl) }, ...secondary.map((accent) => ({ hsl: accent.hsl, neutral: false }))];
  });
}
