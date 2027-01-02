import { CATEGORY_ZONE, type Garment, type ZonaDeLook } from '../../domain/entities/Garment';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import type { StyleId, StyleReference } from '../../domain/entities/StyleReference';
import { evaluatePalette } from '../../domain/services/outfitPalette';
import type { OutfitPreferences } from '../../domain/services/outfitPreferences';
import { STYLE_REFERENCES } from '../../domain/services/styleCatalog';
import { sugerirAccesorios } from '../../domain/services/sugerirAccesorios';
import { describeLook } from '../../domain/usecases/SuggestOutfits';
import { buildStyleVariants, MAX_VARIANTS, STYLE_ZONES, ZONE_LABELS, type StyleCoverage } from './styleVariants';

const enElCatalogo = ({ reference }: StyleCoverage): number => STYLE_REFERENCES.findIndex(({ id }) => id === reference.id);

/** Primero los estilos completos y después los que menos piezas les faltan; a igualdad, como en el catálogo. */
export const ordenDeEstilos = (coverages: readonly StyleCoverage[]): StyleId[] =>
  [...coverages]
    .sort((a, b) => a.missingZones.length - b.missingZones.length || enElCatalogo(a) - enElCatalogo(b))
    .map(({ reference }) => reference.id);

/** Las coberturas nuevas en un orden ya fijado: cargar una prenda no mueve los estilos mientras se miran. Uno que no estaba va al final. */
export function enEseOrden(coverages: readonly StyleCoverage[], orden: readonly StyleId[]): StyleCoverage[] {
  const lugar = ({ reference }: StyleCoverage) => (orden.includes(reference.id) ? orden.indexOf(reference.id) : orden.length);
  return [...coverages].sort((a, b) => lugar(a) - lugar(b));
}

/** Cuántas cartas salen: el largo de buildStyleVariants, sin armarlas. */
const conTope = ({ combinations }: StyleCoverage): number => Math.min(combinations, MAX_VARIANTS);

/** Cuántos looks se ven. Con una zona vacía no hay ninguno. */
export const cuantosLooks = (coverage: StyleCoverage): number => (coverage.complete ? conTope(coverage) : 0);

const textoDeLooks = (cuantos: number): string => `${cuantos} ${cuantos === 1 ? 'look' : 'looks'}`;

/** Debajo del nombre del estilo: "12 looks", "Te falta 1", "Te faltan 3". */
export function textoDelEstilo(coverage: StyleCoverage): string {
  const faltan = coverage.missingZones.length;
  if (faltan === 0) return textoDeLooks(cuantosLooks(coverage));
  return faltan === 1 ? 'Te falta 1' : `Te faltan ${faltan}`;
}

/** En la carta: "94% match · 1 de 12". `indice` empieza en 0. */
export const textoDeLaCarta = (matchPercent: number, indice: number, total: number): string => `${matchPercent}% match · ${indice + 1} de ${total}`;

export interface PiezaQueFalta {
  zona: ZonaDeLook;
  label: string;
}

/** La pieza que pide el estilo en esa zona. Si hay más de una (Techwear tiene dos de arriba), la primera: con esa ya alcanza. */
const piezaDe = ({ slots }: StyleReference, zona: ZonaDeLook) => slots.find(({ categories }) => categories.some((category) => CATEGORY_ZONE[category] === zona));

/** Una etiqueta por cada zona vacía, de arriba a abajo. */
export const loQueFalta = ({ reference, missingZones }: StyleCoverage): PiezaQueFalta[] =>
  missingZones.map((zona) => ({ zona, label: piezaDe(reference, zona)?.label ?? ZONE_LABELS[zona].toLowerCase() }));

/** "una camiseta de fútbol", "unos mocasines oscuros". Lo decide la primera palabra; el test cubre todas las del catálogo. */
export function conArticulo(label: string): string {
  const [primera] = label.split(/[\s,]/);
  const femenino = /as?$/.test(primera);
  const articulo = primera.endsWith('s') ? (femenino ? 'unas' : 'unos') : femenino ? 'una' : 'un';
  return `${articulo} ${label}`;
}

export interface TextosDeLoQueFalta {
  titulo: string;
  detalle: string;
  conBoton: boolean; // "Cargar una prenda"
}

/** Lo que dice la carta con etiquetas. null = no falta nada. */
export function textosDeLoQueFalta(coverage: StyleCoverage): TextosDeLoQueFalta | null {
  const piezas = loQueFalta(coverage);
  const { name } = coverage.reference;
  if (piezas.length === 0) return null;
  if (piezas.length === STYLE_ZONES.length) {
    return { titulo: `${name} en ${piezas.length} prendas`, detalle: 'El color de cada etiqueta es el que tenés que buscar.', conBoton: false };
  }
  if (piezas.length > 1) return { titulo: `Te faltan ${piezas.length} prendas`, detalle: 'Lo demás ya lo tenés.', conBoton: false };
  // El hueco cuenta como una prenda en `combinations`: son justo los looks que va a haber al sumar la que falta.
  const looks = textoDeLooks(conTope(coverage));
  return { titulo: `Ya casi tenés ${name}`, detalle: `Con ${conArticulo(piezas[0].label)} ya armás ${looks}.`, conBoton: true };
}

/** Un look completo del estilo, listo para la carta, la miniatura y la grilla. */
export interface LookDeEstilo {
  id: string;
  garments: Garment[]; // arriba, abajo y calzado
  top: Garment;
  bottom: Garment;
  shoe: Garment;
  matchPercent: number;
  titulo: string;
  accesorios: Garment[];
}

/** Los looks que se ven, con el orden y el porcentaje de buildStyleVariants. Ninguno si falta una zona: ahí va la carta con etiquetas. */
export function looksDelEstilo(coverage: StyleCoverage, preferences: OutfitPreferences): LookDeEstilo[] {
  if (!coverage.complete) return [];
  return buildStyleVariants(coverage, preferences).flatMap(({ id, top, bottom, shoe, matchPercent }) => {
    if (!top || !bottom || !shoe) return []; // no pasa con el estilo completo
    const garments = [top, bottom, shoe];
    return [{ id, garments, top, bottom, shoe, matchPercent, titulo: describeLook(garments, evaluatePalette(garments)).title, accesorios: [] }];
  });
}

/**
 * Los mismos looks con sus accesorios. Aparte, para que el botón no los vuelva a armar. `placard` son todas las prendas, aunque los looks
 * usen solo las que van con un referente. Se piden para toda la lista: así se turnan los que empatan, como en el mazo.
 */
export function conSusAccesorios(looks: readonly LookDeEstilo[], placard: readonly Garment[]): LookDeEstilo[] {
  const sugeridos = sugerirAccesorios(looks.map(({ garments }) => garments), placard);
  return looks.map((look, indice) => ({ ...look, accesorios: sugeridos[indice] ?? [] }));
}

/** Lo que guarda el corazón: el look con su estilo y los accesorios que se ven. Sin título: en Guardados se nombra por sus prendas. */
export const guardadoDeEstilo = ({ id, garments, accesorios }: LookDeEstilo, styleId: StyleId): SavedOutfit => ({
  id,
  styleId,
  garmentIds: garments.map((garment) => garment.id),
  ...(accesorios.length > 0 ? { accesorioIds: accesorios.map((accesorio) => accesorio.id) } : {}),
});

export interface GrupoDePrendas {
  zona: ZonaDeLook;
  titulo: string; // "Arriba", "Abajo", "Calzado"
  prendas: Garment[]; // de más a menos protagonista
}

/** "Tus prendas", sin los grupos vacíos. */
export const prendasPorZona = ({ byZone }: StyleCoverage): GrupoDePrendas[] =>
  STYLE_ZONES.filter((zona) => byZone[zona].length > 0).map((zona) => ({ zona, titulo: ZONE_LABELS[zona], prendas: byZone[zona] }));

/** "7 prendas". */
export const textoDePrendas = (cuantas: number): string => `${cuantas} ${cuantas === 1 ? 'prenda' : 'prendas'}`;
