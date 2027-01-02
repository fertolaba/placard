import type { ZonaDeLook } from '../../../domain/entities/Garment';
import { STYLE_ZONES } from '../../outfits/styleVariants';
import type { Cuadro } from '../saved/cuadrosDelCollage';
import { ANCHO_DE_DISENO, composicionDeLaCarta, type LugarDeCarta } from './composicionDeLaCarta';

/** Las etiquetas de ropa de la carta "Te falta": dónde van, su forma y el tamaño de su letra. */
const LUGAR_DE: Record<ZonaDeLook, LugarDeCarta> = { torso: 'arriba', piernas: 'abajo', pies: 'calzado' };
const TAMANOS: Record<ZonaDeLook, { ancho: number; alto: number }> = {
  torso: { ancho: 152, alto: 156 },
  piernas: { ancho: 116, alto: 156 },
  pies: { ancho: 236, alto: 78 }, // acostada
};
const AL_COSTADO = 12;
const CORTE = 20; // lo que se le saca a cada una de las dos esquinas
const ESQUINA = 10;
const AGUJERO = { radio: 5, alBorde: 18 } as const;
const SUBE_ACOSTADA = 24;

interface Punto {
  x: number;
  y: number;
}

export interface LugarDeLaCarta {
  cuadro: Cuadro;
  /** Por dónde va el hilo, del agujerito al borde de la carta. null = acá va la foto de la prenda. */
  hilo: { desde: Punto; hasta: Punto } | null;
}

/**
 * La misma composición que una carta con las tres prendas. Donde falta una, la etiqueta va en el medio de su cuadro: en una pantalla chica
 * no se achica mientras entre, porque lleva texto. Ni las etiquetas ni los hilos pisan a las demás.
 */
export function lugaresDeLaCarta(ancho: number, altoFotos: number, faltan: readonly ZonaDeLook[]): Record<ZonaDeLook, LugarDeLaCarta> {
  const cuadros = composicionDeLaCarta(ancho, altoFotos, { calzado: true, accesorioArriba: false, accesorioAbajo: false });
  const escala = Math.max(1, ancho / ANCHO_DE_DISENO);
  const lugarDe = (zona: ZonaDeLook): LugarDeLaCarta => {
    const entero = cuadros[LUGAR_DE[zona]]!; // con calzado, los tres están siempre
    if (!faltan.includes(zona)) return { cuadro: entero, hilo: null };
    // En una pantalla baja la composición queda angosta: la de abajo aprovecha lo que sobra a su derecha.
    const lugar = zona === 'piernas' ? Math.max(entero.ancho, ancho - AL_COSTADO - entero.x) : entero.ancho;
    const w = Math.min(lugar, Math.round(TAMANOS[zona].ancho * escala));
    const h = Math.min(entero.alto, Math.round(TAMANOS[zona].alto * escala));
    const x = entero.x + Math.max(0, Math.round((entero.ancho - w) / 2));
    const cuadro = { x, y: entero.y + Math.round((entero.alto - h) / 2), ancho: w, alto: h };
    const agujero = agujeroDe(w, h, zona === 'pies');
    const desde = { x: cuadro.x + agujero.x, y: cuadro.y + agujero.y };
    const hasta = zona === 'pies' ? { x: 0, y: Math.max(entero.y, desde.y - SUBE_ACOSTADA) } : { x: desde.x, y: 0 };
    return { cuadro, hilo: { desde, hasta } };
  };
  return Object.fromEntries(STYLE_ZONES.map((zona) => [zona, lugarDe(zona)])) as Record<ZonaDeLook, LugarDeLaCarta>;
}

const agujeroDe = (ancho: number, alto: number, acostada: boolean): Punto =>
  acostada ? { x: AGUJERO.alBorde, y: alto / 2 } : { x: ancho / 2, y: AGUJERO.alBorde };

/** La etiqueta con las dos esquinas del lado del agujerito cortadas. El agujerito es un hueco: atrás se ve el papel y el hilo (`fillRule` evenodd). */
export function trazoDeEtiqueta(ancho: number, alto: number, acostada: boolean): string {
  const m = 0.5; // medio punto: el borde entra entero
  const [w, h] = [ancho - m, alto - m];
  const { x, y } = agujeroDe(ancho, alto, acostada);
  const r = AGUJERO.radio;
  const forma = acostada
    ? `M${CORTE} ${m} L${w - ESQUINA} ${m} Q${w} ${m} ${w} ${ESQUINA} L${w} ${h - ESQUINA} Q${w} ${h} ${w - ESQUINA} ${h} L${CORTE} ${h} L${m} ${h - CORTE} L${m} ${CORTE} Z`
    : `M${CORTE} ${m} L${w - CORTE} ${m} L${w} ${CORTE} L${w} ${h - ESQUINA} Q${w} ${h} ${w - ESQUINA} ${h} L${ESQUINA} ${h} Q${m} ${h} ${m} ${h - ESQUINA} L${m} ${CORTE} Z`;
  return `${forma} M${x - r} ${y} a${r} ${r} 0 1 0 ${r * 2} 0 a${r} ${r} 0 1 0 ${-r * 2} 0 Z`;
}

/** Un hilo apenas curvo, sin salirse del rectángulo entre sus dos puntas más que unos puntos. */
export const trazoDelHilo = ({ desde, hasta }: NonNullable<LugarDeLaCarta['hilo']>): string =>
  hasta.x === desde.x
    ? `M${desde.x} ${desde.y} Q${desde.x + 5} ${desde.y / 2} ${hasta.x} ${hasta.y}`
    : `M${desde.x} ${desde.y} Q${desde.x / 2} ${desde.y} ${hasta.x} ${hasta.y}`;

export const ROTULO = { tamano: 13, renglon: 16 } as const; // "Te falta"
const PIEZA = { tamano: 20, minimo: 11, renglones: 3 } as const;
export const INTERLINEA = 1.15;
/** Lo que deja libre la etiqueta alrededor del texto. */
export const MARGENES = {
  parada: { izquierda: 9, derecha: 5, arriba: AGUJERO.alBorde + AGUJERO.radio + 5, abajo: 10 },
  acostada: { izquierda: AGUJERO.alBorde + AGUJERO.radio + 11, derecha: 10, arriba: 5, abajo: 9 },
} as const;

/** Cuánto ocupa cada letra con peso 800, en partes del tamaño. Un poco de más, para no quedarse corto. */
function anchoDeTexto(texto: string): number {
  return [...texto].reduce((total, letra) => {
    if (/[ijlí., ]/.test(letra)) return total + 0.31;
    if (/[frt]/.test(letra)) return total + 0.43;
    if (/[mw]/.test(letra)) return total + 0.94;
    return total + (/[A-ZÁÉÍÓÚÑ]/.test(letra) ? 0.74 : 0.63);
  }, 0);
}

/** Cuántos renglones ocupa ese texto en ese ancho, sin partir palabras. null = hay una palabra que no entra. */
function renglonesEn(texto: string, ancho: number): number | null {
  let [renglones, usado] = [1, 0];
  for (const palabra of texto.split(' ')) {
    const mide = anchoDeTexto(palabra);
    if (mide > ancho) return null;
    const junto = usado === 0 ? mide : usado + anchoDeTexto(' ') + mide;
    if (junto <= ancho) usado = junto;
    else [renglones, usado] = [renglones + 1, mide];
  }
  return renglones;
}

/**
 * El tamaño del nombre de la pieza: 20, o lo más grande que entre sin partir una palabra ni pasar de tres renglones. iOS achica un texto
 * largo, pero antes de achicarlo parte las palabras.
 */
export function letraDeLaPieza(nombre: string, cuadro: Pick<Cuadro, 'ancho' | 'alto'>, acostada: boolean, letra: number): number {
  const margen = MARGENES[acostada ? 'acostada' : 'parada'];
  const ancho = cuadro.ancho - margen.izquierda - margen.derecha;
  const alto = cuadro.alto - margen.arriba - margen.abajo - ROTULO.renglon * letra;
  for (let tamano = PIEZA.tamano * letra; tamano > PIEZA.minimo; tamano -= 0.5) {
    const renglones = renglonesEn(nombre, ancho / tamano);
    if (renglones !== null && renglones <= PIEZA.renglones && renglones * tamano * INTERLINEA <= alto) return tamano;
  }
  return PIEZA.minimo;
}

export const enMayuscula = (texto: string): string => texto.charAt(0).toUpperCase() + texto.slice(1);
