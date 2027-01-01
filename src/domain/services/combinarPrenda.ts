import { CATEGORY_ZONE, esCategoriaDeRopa, type BodyZone, type Garment, type ZonaDeLook } from '../entities/Garment';
import type { Outfit } from '../entities/Outfit';
import { looksFor, toOutfit, type RankedLook } from '../usecases/SuggestOutfits';
import { hexToHsl } from './colorHarmony';
import { isExcluded, type OutfitPreferences } from './outfitPreferences';

/** "¿Con qué la combino?": cuántas opciones se muestran como máximo. */
export const MAX_OPCIONES = 5;

/** Lo mejor del placard para una prenda, que está en todas las opciones. */
export interface OpcionesParaPrenda {
  prenda: Garment;
  /** Hasta MAX_OPCIONES, la mejor primero. Vacía = falta ropa (ver `falta`) o nada le va. */
  opciones: readonly Outfit[];
  /** Las prendas distintas que aparecen en todas las ideas válidas, no solo en `opciones`. En la zona de la prenda, ninguna. */
  combinaCon: Readonly<Record<ZonaDeLook, readonly Garment[]>>;
  /** Lo que el placard no tiene y sin lo que no hay outfit: 'torso' o 'piernas'. El calzado nunca falta: se puede ir sin. */
  falta: readonly ZonaDeLook[];
}

/** Una idea válida del motor, con las dos prendas que cambian de una a otra. */
interface Idea {
  look: RankedLook;
  a: string | null; // la que más importa no repetir (ver CAMBIAN); null = sin calzado
  b: string | null;
  descartada: boolean; // hace poco, en el mazo
  puntos: number; // el puntaje del mazo; una descartada queda debajo de todas las demás
  luz: number; // qué tan claro es el abajo
}

/** Lo que cambia según de qué prenda se parte, y primero lo que más importa no repetir. */
const CAMBIAN: Record<ZonaDeLook, readonly [ZonaDeLook, ZonaDeLook]> = {
  torso: ['pies', 'piernas'],
  piernas: ['pies', 'torso'],
  pies: ['piernas', 'torso'],
};

/** Lo que pesa cada cosa al elegir, más que todo lo que sigue junto: los puntajes de 5 ideas no llegan a 1000. */
const ESTRENA_A = 1_000_000; // mostrar otra prenda `a`
const DESCARTADA = 10_000; // lo que resta: antes que repetir una `a` va una descartada, pero nada más que por eso
const ESTRENA_B = 1000; // mostrar otra prenda `b`

const distintas = (ids: readonly (string | null)[]) => new Set(ids).size;

/** Cuánto vale un grupo de opciones. `hay` = cuántas `a` distintas tienen una idea: repetir solo resta si queda otra sin mostrar. */
function valorDe(ideas: readonly Idea[], hay: number): number {
  const deA = ideas.flatMap(({ a }) => a ?? []); // ir sin calzado no es repetirlo
  const repetidas = Math.min(deA.length, hay) - distintas(deA);
  return ideas.reduce((total, { puntos }) => total + puntos, ESTRENA_B * distintas(ideas.map(({ b }) => b)) - ESTRENA_A * repetidas);
}

/** Desde dónde conviene llegar a una prenda: los puntos hasta ahí y la idea que trae (null = se empieza por ella). */
interface Llegada {
  puntos: number;
  por: Idea | null;
}

/**
 * Las `cuantas` ideas que mejor completan a `fijas`, mirando el conjunto: las suma de a una y, si le conviene, cambia las que ya había
 * sumado (un camino de aumento, como al repartir trabajos entre personas). Así un pantalón que va con un solo calzado no queda afuera
 * porque otro se lo sacó. `sinCalzado` = lo que suma una idea sin calzado.
 */
function completar(fijas: readonly Idea[], ideas: readonly Idea[], cuantas: number, sinCalzado: number): Idea[] {
  const elegidas = new Set<Idea>();
  while (elegidas.size < cuantas) {
    const puestas = [...fijas, ...elegidas];
    const [usadasA, usadasB] = [new Set(puestas.map(({ a }) => a)), new Set(puestas.map(({ b }) => b))];
    const hastaA = new Map<string | null, Llegada>();
    for (const { a } of ideas) hastaA.set(a, { puntos: a === null ? sinCalzado : usadasA.has(a) ? 0 : ESTRENA_A, por: null });
    const hastaB = new Map<string | null, Llegada>();
    for (let mejora = true; mejora; ) {
      mejora = false;
      for (const idea of ideas) {
        // Una nueva lleva de `a` a `b`, sumando; una ya elegida vuelve de `b` a `a`: es sacarla.
        const sale = elegidas.has(idea);
        const desde = sale ? hastaB.get(idea.b) : hastaA.get(idea.a);
        if (!desde) continue;
        const puntos = desde.puntos + (sale ? -idea.puntos : idea.puntos);
        const [llegadas, prenda] = sale ? [hastaA, idea.a] : [hastaB, idea.b];
        if (puntos <= (llegadas.get(prenda)?.puntos ?? -Infinity) + 1e-6) continue; // el margen es por los decimales
        llegadas.set(prenda, { puntos, por: idea });
        mejora = true;
      }
    }
    const conEstreno = [...hastaB].map(([b, { puntos, por }]) => ({ por, puntos: puntos + (usadasB.has(b) ? 0 : ESTRENA_B) }));
    let { por } = conEstreno.reduce((mejor, otra) => (otra.puntos > mejor.puntos ? otra : mejor));
    while (por) {
      elegidas.add(por);
      const sale: Idea | null = hastaA.get(por.a)!.por;
      if (sale) elegidas.delete(sale);
      por = sale && hastaB.get(sale.b)!.por;
    }
  }
  return ideas.filter((idea) => elegidas.has(idea));
}

/** Las que siguen a `fijas`: sin repetir `a` mientras haya otra, con la mayor cantidad de `b` y, a igualdad, con el mejor puntaje. */
function elegir(fijas: readonly Idea[], ideas: readonly Idea[]): Idea[] {
  const hay = distintas([...fijas, ...ideas].flatMap(({ a }) => a ?? []));
  // De cada `a` alcanza con las mejores MAX_OPCIONES: si las otras elegidas usan esas `b`, siempre queda una libre.
  const vistas = new Map<string | null, number>();
  const mejores = ideas.filter(({ a }) => {
    const veces = (vistas.get(a) ?? 0) + 1;
    vistas.set(a, veces);
    return veces <= MAX_OPCIONES;
  });
  const cuantas = Math.min(MAX_OPCIONES - fijas.length, ideas.length);
  // Ir sin calzado vale como estrenar uno solo cuando no quedan otros para mostrar: se prueban los dos casos.
  const [una, otra] = [0, ESTRENA_A].map((sinCalzado) => completar(fijas, mejores, cuantas, sinCalzado));
  return valorDe([...fijas, ...otra], hay) > valorDe([...fijas, ...una], hay) ? otra : una;
}

/** Lo que molesta ver una prenda en dos opciones seguidas: antes que nada, el mismo pantalón. */
const PEGADA: Record<BodyZone, number> = { piernas: 100, torso: 10, pies: 1, accesorio: 0 };

const ordenes = (ideas: readonly Idea[]): Idea[][] =>
  ideas.length === 0 ? [[]] : ideas.flatMap((idea) => ordenes(ideas.filter((otra) => otra !== idea)).map((resto) => [idea, ...resto]));

/** De mejor a peor, cambiando lo justo para que no queden pegadas dos con el mismo pantalón. Son 4 como mucho: se prueban todos los órdenes. */
function alternar(ideas: readonly Idea[], anterior: Idea): Idea[] {
  const pegadas = (orden: readonly Idea[]) =>
    orden.reduce((total, { look }, i) => {
      const previas = (i > 0 ? orden[i - 1] : anterior).look.garments;
      return look.garments.reduce((suma, prenda) => suma + (previas.includes(prenda) ? PEGADA[CATEGORY_ZONE[prenda.category]] : 0), total);
    }, 0);
  const candidatos = ordenes(ideas).map((orden) => ({ orden, molestia: pegadas(orden) }));
  return candidatos.reduce((mejor, otro) => (otro.molestia < mejor.molestia ? otro : mejor)).orden;
}

/**
 * Las opciones para `prenda` con lo que hay en `placard`. Las ideas y su puntaje son los del mazo (ver looksFor); acá solo se elige
 * cuáles se ven: primero la mejor y después las que más cambian. Las descartadas hace poco no se esconden: van después de todas las demás.
 */
export function opcionesPara(prenda: Garment, placard: readonly Garment[], preferencias: OutfitPreferences): OpcionesParaPrenda {
  // Un accesorio no arma outfits: no hay nada que buscarle.
  if (!esCategoriaDeRopa(prenda.category)) return { prenda, opciones: [], combinaCon: { torso: [], piernas: [], pies: [] }, falta: [] };
  const zona = CATEGORY_ZONE[prenda.category];
  // Una lista vieja puede tener la misma prenda con los datos de antes, hasta en otra zona.
  const otras = placard.filter(({ id }) => id !== prenda.id);
  const enZona = (una: ZonaDeLook) => (una === zona ? [prenda] : otras.filter(({ category }) => CATEGORY_ZONE[category] === una));
  const ropero: Record<ZonaDeLook, readonly Garment[]> = { torso: enZona('torso'), piernas: enZona('piernas'), pies: enZona('pies') };

  // Sin los descartes, porque looksFor los saca: se apartan después.
  const sinDescartes = preferencias.excluded.size > 0 ? { ...preferencias, excluded: new Set<string>() } : preferencias;
  const [zonaA, zonaB] = CAMBIAN[zona];
  const ideas: Idea[] = [];
  for (const arriba of ropero.torso) {
    for (const abajo of ropero.piernas) {
      const { l: luz } = hexToHsl(abajo.colorHex);
      for (const look of looksFor(arriba, abajo, ropero.pies, sinDescartes)) {
        if (!look?.garments.includes(prenda)) continue; // partiendo de un calzado que no va con esta ropa, sale el par solo
        const idDe = (una: ZonaDeLook) => look.garments.find(({ category }) => CATEGORY_ZONE[category] === una)?.id ?? null;
        const descartada = isExcluded(preferencias, look);
        ideas.push({ look, a: idDe(zonaA), b: idDe(zonaB), descartada, puntos: look.rank - (descartada ? DESCARTADA : 0), luz });
      }
    }
  }
  // De mejor a peor, con el puntaje con el que elige el mazo. Si empatan, va antes la del abajo más claro: separa mejor el color que se
  // repite arriba y en los pies.
  ideas.sort((x, y) => y.puntos - x.puntos || y.look.rating.matchPercent - x.look.rating.matchPercent || y.luz - x.luz);

  const elegidas = ideas.slice(0, 1);
  const lasDemas = elegir(elegidas, ideas.slice(1));
  for (const descartadas of [false, true]) {
    const grupo = lasDemas.filter(({ descartada }) => descartada === descartadas);
    if (grupo.length > 0) elegidas.push(...alternar(grupo, elegidas[elegidas.length - 1]));
  }

  const combinadas = new Set(ideas.flatMap(({ look }) => look.garments));
  const van = (una: ZonaDeLook) => (una === zona ? [] : ropero[una].filter((otra) => combinadas.has(otra)));
  return {
    prenda,
    opciones: elegidas.map(({ look }) => toOutfit(look)),
    combinaCon: { torso: van('torso'), piernas: van('piernas'), pies: van('pies') },
    falta: (['torso', 'piernas'] as const).filter((una) => ropero[una].length === 0),
  };
}
