import { CATEGORY_ZONE, type Garment } from '../entities/Garment';
import { hexToRgb, rgbToLab } from './colorDetection';
import { hexToHsl, scoreOutfit, type Hsl, type LookColor } from './colorHarmony';
import {
  accentGroups,
  evaluatePalette,
  isFashionNeutral,
  isNeutralIn,
  OFF_RULE_MAX_MATCH,
  paletteColors,
  repeatedColor,
  type RepeatedColor,
} from './outfitPalette';
import type { GarmentColor } from './garmentColors';
import { conSuArticulo, enMedioDeFrase, vaConTus } from './nombreEnFrase';
import { coincidenciaWada } from './wada';

/** Las reglas de teoría del color que explican la combinación de los colores dominantes (la "regla de paleta"). */
export const COLOR_RULES = ['neutros', 'acento', 'monocromo', 'analogos', 'complementarios', 'triada', 'contraste'] as const;
export type ColorRule = (typeof COLOR_RULES)[number];

export const isColorRule = (value: unknown): value is ColorRule =>
  typeof value === 'string' && (COLOR_RULES as readonly string[]).includes(value);

/** Un color de los detalles de una prenda que se repite en otra: es lo que "une" el look. */
export interface DetailEcho {
  color: GarmentColor; // el color del detalle
  from: Garment; // la prenda que tiene el detalle
  to: Garment; // la prenda donde se repite
  text: string;
}

/** La combinación del diccionario de Sanzo Wada a la que se parece el look. */
export interface WadaMatch {
  numero: number;
  colores: readonly string[]; // el hex de todos los de la combinación: 2, 3 o 4
  texto: string;
}

export interface OutfitExplanation {
  rule: ColorRule;
  ruleName: string; // "Colores complementarios"; "Color repetido" si el arriba y el calzado comparten el color
  ruleText: string; // la explicación con los colores y las prendas de este look
  echoes: DetailEcho[];
  contrastText: string | null; // qué aporta la mezcla de claros y oscuros (null si no hay nada que decir)
  description: string; // una línea corta para mostrar debajo del título
  wada: WadaMatch | null; // null = no se parece a ninguna
}

const SAME_COLOR_DISTANCE = 15; // en CIELAB: por debajo de esto, el ojo los ve como el mismo color
const ECHO_BONUS = 4; // puntos de "match" por cada detalle que se repite
const MAX_ECHO_BONUS = 8;
/**
 * Lo que un calzado del color del arriba le saca, en el puntaje de color, al mejor calzado neutro para la misma ropa. Es más que
 * MAX_ECHO_BONUS y los puntos de Wada juntos (8 + 3): así tampoco lo pasa uno neutro que repite detalles y coincide con el diccionario.
 */
const REPEATED_COLOR_BONUS = 12;

const RULE_NAMES: Record<ColorRule, string> = {
  neutros: 'Base neutra',
  acento: 'Color de acento',
  monocromo: 'Monocromático',
  analogos: 'Colores análogos',
  complementarios: 'Colores complementarios',
  triada: 'Tríada',
  contraste: 'Contraste libre',
};

interface Dominant {
  garment: Garment;
  name: string;
  hsl: Hsl;
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** "tu remera", "tus zapatillas", "tus Nike SB Dunk Low". */
const yours = (garment: Garment) =>
  `${vaConTus(garment) ? 'tus' : 'tu'} ${enMedioDeFrase(garment)}`;

/** "rojo", "rojo y azul", "rojo, azul y blanco" (sin repetir nombres). */
function listNames(names: string[]): string {
  const unique = [...new Set(names.map(lower))];
  if (unique.length <= 1) return unique[0] ?? '';
  return `${unique.slice(0, -1).join(', ')} y ${unique[unique.length - 1]}`;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function hueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b);
  return Math.min(diff, 360 - diff);
}

function sameColor(a: GarmentColor, b: GarmentColor): boolean {
  if (a.name.toLowerCase() === b.name.toLowerCase()) return true;
  const [l1, a1, b1] = rgbToLab(...hexToRgb(a.hex));
  const [l2, a2, b2] = rgbToLab(...hexToRgb(b.hex));
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2) < SAME_COLOR_DISTANCE;
}

/** Los detalles (colores secundarios) de cada prenda que repiten un color de otra prenda del look. */
export function detailEchoes(garments: readonly Garment[]): DetailEcho[] {
  const echoes: DetailEcho[] = [];
  for (const from of garments) {
    for (const color of from.secondaryColors) {
      for (const to of garments) {
        if (to.id === from.id) continue;
        const dominant = { name: to.colorName, hex: to.colorHex };
        const inDetails = to.secondaryColors.find((item) => sameColor(item, color));
        if (!sameColor(dominant, color) && !inDetails) continue;
        if (echoes.some((echo) => echo.to.id === from.id && echo.from.id === to.id && sameColor(echo.color, color))) continue; // ya se contó al revés
        const where = sameColor(dominant, color)
          ? `el ${lower(dominant.name)} de ${yours(to)}`
          : `los detalles en ${lower(inDetails!.name)} de ${yours(to)}`;
        echoes.push({
          color,
          from,
          to,
          text: `Los detalles en ${lower(color.name)} de ${yours(from)} repiten ${where}: esa repetición conecta las prendas.`,
        });
      }
    }
  }
  return echoes;
}

/** Puntos extra de "match" por los detalles que se repiten entre prendas. */
export function echoBonus(garments: readonly Garment[]): number {
  return Math.min(MAX_ECHO_BONUS, detailEchoes(garments).length * ECHO_BONUS);
}

/** Los extremos de luz: ningún calzado neutro contrasta más con la ropa que uno de estos dos. */
const NEUTRAL_EXTREMES: readonly LookColor[] = [0, 1].map((l) => ({ hsl: { h: 0, s: 0, l }, neutral: true }));

/**
 * Qué tan bien van los colores de un look, de 0 a 100: la armonía de la paleta, los detalles que se repiten y el diccionario de Wada.
 * Es el único puntaje de color: lo usan el mazo, los estilos y Guardados.
 */
export function colorMatch(garments: readonly Garment[]): number {
  const repeated = repeatedColor(garments);
  const harmony = repeated
    ? // Dos veces el mismo color vale más que el color y un neutro: se parte del mejor calzado neutro que podría llevar esa ropa.
      REPEATED_COLOR_BONUS +
      Math.max(...NEUTRAL_EXTREMES.map((shoe) => scoreOutfit([...paletteColors(garments.filter((item) => item !== repeated.shoe)), shoe])))
    : scoreOutfit(paletteColors(garments));
  return conWada(garments, Math.min(100, harmony + echoBonus(garments)));
}

/** Le suma los puntos de Wada. Nunca baja, y con un acento fuera de regla no lo llevan a más de OFF_RULE_MAX_MATCH. */
function conWada(garments: readonly Garment[], puntaje: number): number {
  const coincidencia = coincidenciaWada(garments);
  if (!coincidencia) return puntaje;
  const tope = evaluatePalette(garments).offRule ? OFF_RULE_MAX_MATCH : 100;
  return Math.max(puntaje, Math.min(tope, puntaje + coincidencia.puntos));
}

function pickRule(colorful: Dominant[]): { rule: ColorRule; distance: number } {
  if (colorful.length === 0) return { rule: 'neutros', distance: 0 };
  if (colorful.length === 1) return { rule: 'acento', distance: 0 };
  const distances: number[] = [];
  for (let i = 0; i < colorful.length; i++) {
    for (let j = i + 1; j < colorful.length; j++) distances.push(hueDistance(colorful[i].hsl.h, colorful[j].hsl.h));
  }
  const max = Math.max(...distances);
  const min = Math.min(...distances);
  if (max <= 12) return { rule: 'monocromo', distance: max };
  if (max <= 30) return { rule: 'analogos', distance: max };
  if (colorful.length === 2) {
    if (max >= 150) return { rule: 'complementarios', distance: max };
    if (max >= 100 && max <= 140) return { rule: 'triada', distance: max };
    return { rule: 'contraste', distance: max };
  }
  return min >= 100 ? { rule: 'triada', distance: min } : { rule: 'contraste', distance: max };
}

function ruleText(rule: ColorRule, distance: number, colorful: Dominant[], neutrals: Dominant[]): string {
  const colorNames = listNames(colorful.map((item) => item.name));
  const neutralNames = listNames(neutrals.map((item) => item.name));
  const [first, second] = colorful;
  const pair = first && second ? `${capitalize(lower(first.name))} y ${lower(second.name)}` : '';
  const withNeutrals = neutrals.length > 0 ? ` ${capitalize(neutralNames)} ${neutrals.length > 1 ? 'suman' : 'suma'} una base neutra que ordena el conjunto.` : '';
  const sameName = new Set(colorful.map((item) => lower(item.name))).size === 1;

  switch (rule) {
    case 'neutros':
      return `${capitalize(neutralNames)} son colores neutros: no compiten entre sí, por eso combinan con todo y el conjunto se ve prolijo. El interés lo ponen el contraste de luz y las texturas.`;
    case 'acento':
      return `El ${lower(first.name)} de ${yours(first.garment)} es el único color vivo, y ${neutralNames} lo ${neutrals.length > 1 ? 'acompañan' : 'acompaña'} sin competir. Es la regla del color de acento: un protagonista y el resto en calma.`;
    case 'monocromo':
      if (sameName) {
        return `El ${colorNames} se repite en ${listNames(colorful.map((item) => yours(item.garment)))}. Un look monocromático se ve continuo, alarga la figura y es difícil que falle.${withNeutrals}`;
      }
      return `${capitalize(colorNames)} son el mismo tono en distintas intensidades. Un look monocromático se ve continuo, alarga la figura y es difícil que falle.${withNeutrals}`;
    case 'analogos':
      return `${colorful.length > 2 ? capitalize(colorNames) : pair} están a ${distance}° en el círculo cromático: son colores análogos, vecinos que comparten base y por eso se ven armónicos sin esfuerzo.${withNeutrals}`;
    case 'complementarios':
      return `${pair} están casi opuestos en el círculo cromático (${distance}°): son complementarios y se realzan entre sí. Funcionan mejor cuando uno domina y el otro acompaña.${withNeutrals}`;
    case 'triada':
      return colorful.length > 2
        ? `${capitalize(colorNames)} están separados alrededor de 120° en el círculo cromático: forman una tríada, una mezcla vibrante pero equilibrada.${withNeutrals}`
        : `${pair} están a ${distance}° en el círculo cromático, la distancia de una tríada: contrastan con energía sin llegar a chocar.${withNeutrals}`;
    case 'contraste':
      return `${colorful.length > 2 ? capitalize(colorNames) : pair} no son vecinos ni opuestos en el círculo cromático (${distance}°), así que la combinación es más arriesgada.${
        neutrals.length > 0
          ? ` ${capitalize(neutralNames)} ${neutrals.length > 1 ? 'ayudan' : 'ayuda'} a calmarla.`
          : ' Sumar un neutro o un detalle que los una la haría más segura.'
      }`;
  }
}

/** Por qué va un look con el mismo color en el arriba y en el calzado ("Verde de arriba a abajo"). */
function repeatedText({ top, shoe }: RepeatedColor, colorful: Dominant[], neutrals: Dominant[]): string {
  const same = lower(top.colorName) === lower(shoe.colorName);
  const opening = same
    ? `El ${lower(top.colorName)} de ${yours(top)} vuelve en ${yours(shoe)}`
    : `El ${lower(top.colorName)} de ${yours(top)} y el ${lower(shoe.colorName)} de ${yours(shoe)} son de la misma familia`;
  const isBottom = ({ garment }: Dominant) => CATEGORY_ZONE[garment.category] === 'piernas';
  const [neutral, vivid] = [neutrals.find(isBottom), colorful.find(isBottom)];
  const middle = neutral
    ? ` En el medio, ${yours(neutral.garment)} no ${vaConTus(neutral.garment) ? 'compiten' : 'compite'}.`
    : vivid
      ? ` En el medio va el ${lower(vivid.name)} de ${yours(vivid.garment)}.`
      : '';
  return `${opening}: un mismo color arriba y en los pies une el look de punta a punta y se ve pensado.${middle}`;
}

function contrastText(dominants: Dominant[]): string | null {
  const sorted = [...dominants].sort((a, b) => a.hsl.l - b.hsl.l);
  const darkest = sorted[0];
  const lightest = sorted[sorted.length - 1];
  const range = lightest.hsl.l - darkest.hsl.l;
  if (range >= 0.45) {
    return `Mezcla claros y oscuros (${lower(lightest.name)} con ${lower(darkest.name)}): ese contraste de luz le da estructura al look.`;
  }
  if (range < 0.15) return 'Todos los colores tienen una luminosidad parecida: el look se ve suave y parejo.';
  return null;
}

/** La idea del look en una línea corta. */
function shortIdea({ colorful, repeated }: LookColors): string {
  if (repeated) return 'El color de arriba vuelve en los pies';
  const ideas: Record<ColorRule, string> = {
    neutros: 'Neutros que no compiten entre sí',
    acento: `Un toque de ${lower(colorful[0]?.name ?? 'color')} sobre neutros`,
    monocromo: 'Un mismo tono en distintas intensidades',
    analogos: 'Tonos vecinos del círculo cromático',
    complementarios: 'Opuestos que se realzan',
    triada: 'Contraste vibrante y equilibrado',
    contraste: 'Una mezcla atrevida',
  };
  return ideas[pickRule(colorful).rule];
}

/** La idea de los colores de un look en una línea corta: la de la carta del mazo, sin los detalles. */
export const colorIdea = (garments: readonly Garment[]): string => shortIdea(readColors(garments));

interface LookColors {
  dominants: Dominant[];
  neutrals: Dominant[];
  colorful: Dominant[];
  repeated: RepeatedColor | null;
}

/** Los colores de un look separados en neutros y vivos, y el que se repite arriba y en el calzado. */
function readColors(garments: readonly Garment[]): LookColors {
  const dominants: Dominant[] = garments.map((garment) => ({ garment, name: garment.colorName, hsl: hexToHsl(garment.colorHex) }));
  const isNeutral = ({ garment, hsl }: Dominant) => isNeutralIn(garment, hsl);
  const neutrals = dominants
    .filter(isNeutral)
    // Un celeste es neutro solo porque es jean: se lo nombra así.
    .map((item) => (isFashionNeutral(item.hsl) ? item : { ...item, name: `jean ${lower(item.name)}` }));
  // Los colores vivos: los principales y, además, los secundarios vivos de un tono que ningún principal aporta
  // (el rojo de unas Jordan blancas), así la regla que se explica es la misma con la que se evaluó el look.
  const colorful = dominants.filter((item) => !isNeutral(item));
  for (const group of accentGroups(garments)) {
    if (group.fromPrincipal) continue;
    const [accent] = group.accents;
    colorful.push({ garment: accent.garment, name: accent.color.name, hsl: accent.hsl });
  }
  return { dominants, neutrals, colorful, repeated: repeatedColor(garments) };
}

/** La regla de color de un look, sin armar la explicación. */
export function colorRuleOf(garments: readonly Garment[]): ColorRule {
  const { colorful, repeated } = readColors(garments);
  return repeated ? 'monocromo' : pickRule(colorful).rule;
}

/** A qué combinación del diccionario se parece el look, para mostrarla. */
function wadaDe(garments: readonly Garment[]): WadaMatch | null {
  const coincidencia = coincidenciaWada(garments);
  if (!coincidencia) return null;
  const { numero, colores, prendas } = coincidencia;
  const quienes = prendas.length === 3 ? 'Tus colores' : capitalize(prendas.map(conSuArticulo).join(' y '));
  const texto = `${quienes} se parecen a la combinación ${numero} del diccionario de Sanzo Wada, un artista y diseñador de vestuario japonés de los años 30.`;
  return { numero, colores, texto };
}

/** Explica por qué combinan las prendas de un look: la regla de color de los dominantes, los detalles que se repiten y el diccionario de Wada. */
export function explainOutfit(garments: readonly Garment[]): OutfitExplanation {
  const colors = readColors(garments);
  const { dominants, neutrals, colorful, repeated } = colors;
  const echoes = detailEchoes(garments);
  const description = `${shortIdea(colors)}${echoes.length > 0 ? ', con detalles que se repiten' : ''}`;
  const light = dominants.length > 0 ? contrastText(dominants) : null;
  const wada = wadaDe(garments);
  if (repeated) {
    return {
      rule: 'monocromo',
      ruleName: 'Color repetido',
      ruleText: repeatedText(repeated, colorful, neutrals),
      echoes,
      contrastText: light,
      description,
      wada,
    };
  }
  const { rule, distance } = pickRule(colorful);
  return {
    rule,
    ruleName: RULE_NAMES[rule],
    ruleText: ruleText(rule, Math.round(distance), colorful, neutrals),
    echoes,
    contrastText: light,
    description,
    wada,
  };
}
